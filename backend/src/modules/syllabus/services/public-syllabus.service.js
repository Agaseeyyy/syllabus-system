const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const { prisma } = require("../../../shared/lib/db");
const { AppError } = require("../../../shared/utils/AppError");
const { templateService } = require("../../templates");
const { assertSyllabusOwner } = require("../syllabus.service");

// Cache directory for public PDFs
const PDF_CACHE_DIR = path.join(os.tmpdir(), "sam-public-pdf-cache");
const CACHE_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours

async function ensureCacheDir() {
  try {
    if (!fs.existsSync(PDF_CACHE_DIR)) {
      await fsp.mkdir(PDF_CACHE_DIR, { recursive: true });
    }
  } catch (_) {}
}

/**
 * Clean and lightweight in-memory rate limiter for public endpoints.
 * 60 requests per minute per IP.
 */
const rateLimitMap = new Map();

function publicRateLimiter(req, res, next) {
  const ip = req.ip || req.headers["x-forwarded-for"] || "anonymous";
  const now = Date.now();
  const windowMs = 60 * 1000;
  const maxRequests = 60;

  const record = rateLimitMap.get(ip) || { count: 0, resetTime: now + windowMs };

  if (now > record.resetTime) {
    record.count = 1;
    record.resetTime = now + windowMs;
  } else {
    record.count += 1;
  }

  rateLimitMap.set(ip, record);

  // Periodically clean up old entries
  if (rateLimitMap.size > 5000) {
    for (const [key, val] of rateLimitMap.entries()) {
      if (now > val.resetTime) rateLimitMap.delete(key);
    }
  }

  if (record.count > maxRequests) {
    res.setHeader("Retry-After", Math.ceil((record.resetTime - now) / 1000));
    return res.status(429).json({
      error: "Too many requests. Please try again in a few moments.",
    });
  }

  next();
}

/**
 * Toggle public share status for an approved syllabus.
 */
async function togglePublicShare({ syllabusId, isPublic, userId }) {
  const syllabus = await prisma.syllabus.findUnique({
    where: { id: syllabusId },
    select: { id: true, creatorId: true, status: true, isPublic: true, publicShareToken: true },
  });

  if (!syllabus) {
    throw new AppError("Syllabus not found.", 404);
  }
  assertSyllabusOwner(syllabus, userId);

  if (isPublic && syllabus.status !== "APPROVED") {
    throw new AppError(
      "Only approved syllabi can be publicly shared.",
      400,
    );
  }

  let token = syllabus.publicShareToken;
  if (isPublic && !token) {
    token = crypto.randomBytes(12).toString("hex");
  }

  const updated = await prisma.syllabus.update({
    where: { id: syllabusId },
    data: {
      isPublic: Boolean(isPublic),
      publicShareToken: isPublic ? token : syllabus.publicShareToken,
    },
    select: {
      id: true,
      isPublic: true,
      publicShareToken: true,
      status: true,
    },
  });

  return updated;
}

/**
 * Get sanitized public info for an approved syllabus.
 * Omits all internal comments, activity feeds, creator IDs, and draft metadata.
 */
async function getPublicSyllabus(token) {
  if (!token) throw new AppError("Share token is required.", 400);

  const syllabus = await prisma.syllabus.findFirst({
    where: {
      publicShareToken: token,
      isPublic: true,
      status: "APPROVED",
    },
    select: {
      id: true,
      academicYear: true,
      semester: true,
      yearLevel: true,
      updatedAt: true,
      courses: {
        select: {
          courseCode: true,
          title: true,
          units: true,
        },
      },
      program: { select: { name: true } },
    },
  });

  if (!syllabus) {
    throw new AppError("Public syllabus not found or link has expired.", 404);
  }

  return {
    courseCode: syllabus.courses.courseCode,
    title: syllabus.courses.title,
    units: syllabus.courses.units,
    academicYear: syllabus.academicYear,
    semester: syllabus.semester,
    yearLevel: syllabus.yearLevel,
    programName: syllabus.program?.name,
    updatedAt: syllabus.updatedAt,
    pdfUrl: `/api/v1/syllabus/public/${token}/pdf`,
  };
}

/**
 * Stream public syllabus PDF with disk caching in temp directory.
 */
const {
  normalizeProgramPoCoContents,
} = require("../../templates");
const { convertDocxBufferToPdf } = require("../../../shared/lib/document-converter");
const {
  fillEmptyWithPlaceholders,
  stripUnresolvedPlaceholders,
} = require("../../templates");

async function getPublicSyllabusPdfBuffer(token) {
  if (!token) throw new AppError("Share token is required.", 400);

  const syllabus = await prisma.syllabus.findFirst({
    where: {
      publicShareToken: token,
      isPublic: true,
      status: "APPROVED",
    },
    select: {
      id: true,
      status: true, archived: true, courseId: true, programId: true,
      academicYear: true, semester: true, yearLevel: true,
      standardsSnapshot: true, choiceSelections: true, selectedProgramOutcomes: true,
      templateId: true,
      contents: true,
      updatedAt: true,
      template: {
        select: {
          structure: true,
        },
      },
      courses: { select: { courseCode: true } },
    },
  });

  if (!syllabus) {
    throw new AppError("Public syllabus not found or link has expired.", 404);
  }

  await ensureCacheDir();

  const cacheKey = `${syllabus.id}-${syllabus.updatedAt.getTime()}-${syllabus.standardsSnapshot?.revision ?? "legacy"}-layout-v9.pdf`;
  const cacheFilePath = path.join(PDF_CACHE_DIR, cacheKey);

  // Check cache hit
  try {
    const stats = await fsp.stat(cacheFilePath);
    if (Date.now() - stats.mtimeMs < CACHE_TTL_MS) {
      const buffer = await fsp.readFile(cacheFilePath);
      return {
        buffer,
        filename: `syllabus-${syllabus.courses.courseCode.replace(/[^a-zA-Z0-9_-]/g, "_")}.pdf`,
      };
    }
  } catch (_) {
    // Cache miss or expired
  }

  // Generate PDF via template and docx converter
  const { resolveSyllabusStandards } = require("./standards.service");
  const standards = await resolveSyllabusStandards(syllabus);
  const effectiveContents = fillEmptyWithPlaceholders(
    standards.contents,
    syllabus.template?.structure,
  );

  // Public-render boundary: an empty section can still be submitted, so unresolved
  // "[COURSE OUTCOMES]" style markers are stripped here and reported. Staff
  // renders keep them, and submitting is never blocked.
  const publicContents = stripUnresolvedPlaceholders(effectiveContents);
  if (publicContents.removed > 0) {
    console.warn("[public-share] stripped unresolved placeholders", {
      syllabusId: syllabus.id,
      tokens: publicContents.removed,
    });
  }

  // Public share is always regenerated clean: the manual annotation layer is
  // dropped at parse time, so an annotated internal render can never leak into
  // the shared PDF. This is the only writer of the PDF cache below, so every
  // cached entry is a clean render too.
  const { buffer: docxBuffer } = await templateService.generateTemplateDocument(
    syllabus.templateId,
    normalizeProgramPoCoContents(publicContents.contents, syllabus.template?.structure),
    { annotations: false },
  );

  const pdfBuffer = await convertDocxBufferToPdf(docxBuffer);

  // Write to cache asynchronously
  fsp.writeFile(cacheFilePath, pdfBuffer).catch((err) => {
    console.error("Failed to write public syllabus PDF cache:", err);
  });

  return {
    buffer: pdfBuffer,
    filename: `syllabus-${syllabus.courses.courseCode.replace(/[^a-zA-Z0-9_-]/g, "_")}.pdf`,
  };
}

module.exports = {
  publicRateLimiter,
  togglePublicShare,
  getPublicSyllabus,
  getPublicSyllabusPdfBuffer,
};
