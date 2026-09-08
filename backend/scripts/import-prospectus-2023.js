"use strict";

// Import "Curriculum 2023" courses for BSIT / BSCS / BSIS / BLIS from the
// 2023 prospectus docx files (.files/prospectus/). Course rows, placement,
// units and prerequisites were extracted from those docx files and verified
// against each semester page's "TOTAL UNITS" line; duplicated pages in the
// source documents were reconciled.
//
// The prospectus has no course descriptions and no lecture/lab hour splits,
// so the script also fills in:
//   - courseDescription: a one-sentence placeholder derived from the title
//   - classComponents:   heuristic Lec/Lab split (see classComponentsFor)
// so a syllabus can be generated for every imported course right away.
//
// Idempotent: courses upsert by courseCode, curricula upsert by
// (programId + name), curriculum courses upsert by (curriculumId, courseId).
//
// Usage (from backend/):
//   node scripts/import-prospectus-2023.js --dry-run
//   node scripts/import-prospectus-2023.js
//   node scripts/import-prospectus-2023.js --replace   # wipe + recreate the 4 curricula
//
// --replace deletes CurriculumCourse/ClassComponent/Courses rows that belong
// ONLY to the four "Curriculum 2023" curricula (cascade-safe), then reimports.

const { config } = require("dotenv");
if (process.env.DATABASE_URL === undefined) config({ path: require("path").resolve(__dirname, "../.env") });

const { prisma } = require("../src/shared/lib/db");

const CURRICULUM_NAME = "Curriculum 2023";

const DRY_RUN = process.argv.includes("--dry-run");
const REPLACE = process.argv.includes("--replace");

// ---------------------------------------------------------------------------
// Course rows extracted from the prospectus docx files.
// [code, title, units, prerequisites, year, semester]
// Semester values match the app's canonical strings ("1st Semester" /
// "2nd Semester" / "Summer").
// ---------------------------------------------------------------------------

const BSIT = [
  // Year 1 — 1st Semester (26 units)
  ["CCIT 101", "INTRODUCTION TO COMPUTING", 3, "NONE", 1, "1st Semester"],
  ["CCIT 102", "COMPUTER PROGRAMMING 1", 3, "NONE", 1, "1st Semester"],
  ["IT 115", "NETWORKING 1", 3, "NONE", 1, "1st Semester"],
  ["ITA 112", "MULTIMEDIA SYSTEMS", 3, "NONE", 1, "1st Semester"],
  ["GE 5", "PURPOSIVE COMMUNICATION", 3, "NONE", 1, "1st Semester"],
  ["GE 1", "UNDERSTANDING THE SELF", 3, "NONE", 1, "1st Semester"],
  ["GE 8", "ETHICS", 3, "NONE", 1, "1st Semester"],
  ["PE 1", "PHYSICAL ACTIVITIES TOWARD HEALTH AND FITNESS 1 (PATHFit 1): MOVEMENT COMPETENCY TRAINING", 2, "NONE", 1, "1st Semester"],
  ["NSTP 1", "NATIONAL SERVICE TRAINING PROGRAM 1", 3, "NONE", 1, "1st Semester"],
  // Year 1 — 2nd Semester (26 units)
  ["CCIT 103", "COMPUTER PROGRAMMING 2", 3, "CCIT 102", 1, "2nd Semester"],
  ["IT 127", "INTRODUCTION TO HUMAN COMPUTER INTERACTION", 3, "CCIT 101, CCIT 102/ ITA 121", 1, "2nd Semester"],
  ["IT 1210", "DISCRETE MATHEMATICS", 3, "NONE", 1, "2nd Semester"],
  ["IT 1211", "NETWORKING 2", 3, "IT 115", 1, "2nd Semester"],
  ["ITA 121", "WEB SYSTEMS AND TECHNOLOGIES 1", 3, "CCIT 101/ IT 127", 1, "2nd Semester"],
  ["GE 3", "THE CONTEMPORARY WORLD", 3, "NONE", 1, "2nd Semester"],
  ["GE 4", "MATHEMATICS IN THE MODERN WORLD", 3, "NONE", 1, "2nd Semester"],
  ["PE 2", "PHYSICAL ACTIVITIES TOWARD HEALTH AND FITNESS 2 (PATHFit 2): EXERCISE-BASED FITNESS ACTIVITIES", 2, "PE 1", 1, "2nd Semester"],
  ["NSTP 2", "NATIONAL SERVICE TRAINING PROGRAM 2", 3, "NSTP 1", 1, "2nd Semester"],
  // Year 2 — 1st Semester (26 units)
  ["CCIT 104", "DATA STRUCTURES AND ALGORITHMS", 3, "CCIT 103, IT 1210", 2, "1st Semester"],
  ["CCIT 105", "INFORMATION MANAGEMENT", 3, "CCIT 103/ CCIT 104", 2, "1st Semester"],
  ["IT 213", "OBJECT ORIENTED PROGRAMMING", 3, "CCIT 103/ CCIT 105", 2, "1st Semester"],
  ["ITA 215", "IT INFRASTRUCTURE & NETWORK TECHNOLOGIES", 3, "IT 1211", 2, "1st Semester"],
  ["ITA 216", "PLATFORM SECURITY", 3, "IT 1211/ ITA 215", 2, "1st Semester"],
  ["ITA 213", "MOBILE TECHNOLOGY 1", 3, "ITA 121, IT 127/ IT 213, CCIT 104", 2, "1st Semester"],
  ["GE 7", "SCIENCE, TECHNOLOGY AND SOCIETY", 3, "NONE", 2, "1st Semester"],
  ["GE ELECT 7", "INDIGENOUS CREATIVE CRAFTS", 3, "NONE", 2, "1st Semester"],
  ["PE 3", "PHYSICAL ACTIVITIES TOWARD HEALTH AND FITNESS 3 (PATHFit 3): Menu of Dance, Sports, Martial Arts, Group Exercise, Outdoor And Adventure Activities", 2, "PE 2", 2, "1st Semester"],
  // Year 2 — 2nd Semester (25 units)
  ["IT 225", "ADVANCED DATABASE SYSTEMS", 3, "CCIT 105", 2, "2nd Semester"],
  ["ITA 223", "INTEGRATIVE PROGRAMMING AND TECHNOLOGIES 1", 3, "IT 213", 2, "2nd Semester"],
  ["ITA 225", "PROBABILITY AND STATISTICS IN INFORMATION TECHNOLOGY", 3, "IT 1210", 2, "2nd Semester"],
  ["ITA 226", "CYBERSECURITY", 3, "ITA 215", 2, "2nd Semester"],
  ["ITA 227", "IT PROJECT MANAGEMENT", 3, "NONE", 2, "2nd Semester"],
  ["GE 2", "READINGS IN PHILIPPINE HISTORY", 3, "NONE", 2, "2nd Semester"],
  ["GE 9", "THE LIFE AND WORKS OF RIZAL", 3, "NONE", 2, "2nd Semester"],
  ["GE ELECT 4", "GENDER AND SOCIETY", 3, "NONE", 2, "2nd Semester"],
  ["PE 4", "PHYSICAL ACTIVITIES TOWARD HEALTH AND FITNESS 4 (PATHFit 4): Menu of Dance, Sports, Group Exercise, Outdoor And Adventure Activities", 2, "PE 3", 2, "2nd Semester"],
  // Year 3 — 1st Semester (25 units)
  ["CCIT 106", "APPLICATION DEVELOPMENT AND EMERGING TECHNOLOGIES", 3, "CCIT 105", 3, "1st Semester"],
  ["IT 317", "SYSTEMS INTEGRATION AND ARCHITECTURE 1", 3, "ITA 227", 3, "1st Semester"],
  ["IT 3110", "QUANTITATIVE METHODS", 3, "ITA 225", 3, "1st Semester"],
  ["IT 3111", "INFORMATION ASSURANCE AND SECURITY 1", 3, "CCIT 105, ITA 226/ IT 317", 3, "1st Semester"],
  ["ITA 315", "METHODS OF RESEARCH IN COMPUTING", 3, "IT 3110", 3, "1st Semester"],
  ["ELECT 1", "ELECTIVE 1", 3, "", 3, "1st Semester"],
  ["ELECT 2", "ELECTIVE 2", 3, "", 3, "1st Semester"],
  ["ITA 3110", "ENGLISH PROFICIENCY PROGRAM", 1, "NONE", 3, "1st Semester"],
  ["GE 6", "ART APPRECIATION", 3, "NONE", 3, "1st Semester"],
  // Year 3 — 2nd Semester (18 units)
  ["IT 329", "SOCIAL AND PROFESSIONAL ISSUES", 3, "3rd Yr Standing", 3, "2nd Semester"],
  ["IT 3210", "INFORMATION ASSURANCE AND SECURITY 2", 3, "IT 3111", 3, "2nd Semester"],
  ["IT 3211", "CAPSTONE PROJECT 1", 3, "3rd Yr Standing/ IT 329", 3, "2nd Semester"],
  ["ELECT 3", "ELECTIVE 3", 3, "", 3, "2nd Semester"],
  ["ELECT 4", "ELECTIVE 4", 3, "", 3, "2nd Semester"],
  ["GE ELECT 8", "READING VISUAL ART", 3, "NONE", 3, "2nd Semester"],
  // Year 4 — 1st Semester (6 units)
  ["IT 4112", "SYSTEMS ADMINISTRATION AND MAINTENANCE", 3, "IT 3210", 4, "1st Semester"],
  ["IT 4113", "CAPSTONE PROJECT 2", 3, "IT 3211", 4, "1st Semester"],
  // Year 4 — 2nd Semester (9 units)
  ["IT 4214", "OJT TRAINING/PRACTICUM (486 HRS)", 9, "4th Yr Standing", 4, "2nd Semester"],
];

const BSIT_ELECTIVES = [
  // Professional Electives pool (take in the listed semester; free electives)
  ["ITEC 311", "WEB SYSTEMS AND TECHNOLOGIES 2", 3, "ITA 121", 3, "1st Semester"],
  ["ITEC 312", "INTEGRATIVE PROGRAMMING AND TECHNOLOGIES 2", 3, "ITA 223", 3, "1st Semester"],
  ["ITEC 314", "MOBILE TECHNOLOGY 2", 3, "ITA 213", 3, "1st Semester"],
  ["ITEC 315", "IT SECURITY & MANAGEMENT", 3, "ITA 215", 3, "1st Semester"],
  ["ITEC 316", "EMBEDDED SYSTEMS", 3, "NONE", 3, "1st Semester"],
  ["ITEC 317", "DIGITAL FORENSIC", 3, "NONE", 3, "1st Semester"],
  ["ITEC 320", "ECOMMERCE TECHNOLOGY", 3, "ITA 121", 3, "2nd Semester"],
  ["ITEC 321", "WEB SYSTEMS AND TECHNOLOGIES 3", 3, "ITEC 311", 3, "2nd Semester"],
  ["ITEC 322", "DEFENSIVE PROGRAMMING", 3, "NONE", 3, "2nd Semester"],
  ["ITEC 323", "INTERNET OF THINGS (IOT)", 3, "ITA 226", 3, "2nd Semester"],
  ["ITEC 324", "SYSTEMS INTEGRATION AND ARCHITECTURE 2", 3, "IT 317", 3, "2nd Semester"],
  ["ITEC 3121", "PLATFORM TECHNOLOGIES", 3, "CCIT 103", 3, "1st Semester"],
  ["ITEC 3122", "SYSTEM QUALITY ASSURANCE", 3, "NONE", 3, "2nd Semester"],
];

const BSCS = [
  // Year 1 — 1st Semester (23 units)
  ["CCCS 101", "INTRODUCTION TO COMPUTING", 3, "NONE", 1, "1st Semester"],
  ["CCCS 102", "FUNDAMENTALS OF PROGRAMMING", 3, "NONE", 1, "1st Semester"],
  ["CSAM 112", "LINEAR ALGEBRA", 3, "NONE", 1, "1st Semester"],
  ["GE 1", "UNDERSTANDING THE SELF", 3, "NONE", 1, "1st Semester"],
  ["GE 2", "READINGS IN PHILIPPINE HISTORY", 3, "NONE", 1, "1st Semester"],
  ["GE ELECT 4", "GENDER AND SOCIETY", 3, "NONE", 1, "1st Semester"],
  ["PE 1", "PHYSICAL ACTIVITIES TOWARDS HEALTH AND FITNESS 1 (PATHFit 1): MOVEMENT COMPETENCY TRAINING", 2, "NONE", 1, "1st Semester"],
  ["NSTP 1", "NATIONAL SERVICE TRAINING PROGRAM 1", 3, "NONE", 1, "1st Semester"],
  // Year 1 — 2nd Semester (23 units)
  ["CCCS 103", "INTERMEDIATE PROGRAMMING", 3, "CCCS 102", 1, "2nd Semester"],
  ["CSAM 122", "CALCULUS FOR COMPUTER SCIENCE", 3, "CSAM 112", 1, "2nd Semester"],
  ["CSAM 121", "DISCRETE STRUCTURES 1", 3, "CSAM 112", 1, "2nd Semester"],
  ["GE 8", "ETHICS", 3, "NONE", 1, "2nd Semester"],
  ["GE 4", "MATHEMATICS IN THE MODERN WORLD", 3, "NONE", 1, "2nd Semester"],
  ["GE 3", "THE CONTEMPORARY WORLD", 3, "NONE", 1, "2nd Semester"],
  ["PE 2", "PHYSICAL ACTIVITIES TOWARDS HEALTH AND FITNESS 2 (PATHFit 2): EXERCISE-BASED FITNESS ACTIVITIES", 2, "PE 1", 1, "2nd Semester"],
  ["NSTP 2", "NATIONAL SERVICE TRAINING PROGRAM 2", 3, "NSTP 1", 1, "2nd Semester"],
  // Year 2 — 1st Semester (26 units)
  ["CCCS 104", "DATA STRUCTURES AND ALGORITHMS", 3, "CCCS 103", 2, "1st Semester"],
  ["CS 214", "OBJECT ORIENTED PROGRAMMING", 3, "CCCS 103", 2, "1st Semester"],
  ["CS 215", "OPERATING SYSTEMS", 3, "CCCS 103", 2, "1st Semester"],
  ["CSAC 212", "INTRODUCTION TO ARTIFICIAL INTELLIGENCE", 3, "CCCS 103, CSAM 112", 2, "1st Semester"],
  ["CSAM 211", "ORDINARY DIFFERENTIAL EQUATIONS", 3, "CSAM 122", 2, "1st Semester"],
  ["CSAM 212", "DISCRETE STRUCTURES 2", 3, "CSAM 121", 2, "1st Semester"],
  // Prospectus prints a 26-unit total but lists GE 7 at 2 units; every
  // sibling program lists GE 7 at 3 units, so 3 is used here.
  ["GE 7", "SCIENCE, TECHNOLOGY AND SOCIETY", 3, "NONE", 2, "1st Semester"],
  ["GE 6", "ART APPRECIATION", 3, "NONE", 2, "1st Semester"],
  ["PE 3", "PHYSICAL ACTIVITIES TOWARDS HEALTH AND FITNESS 3 (PATHFit 3): Menu of Dance, Sports, Martial Arts, Group Exercise, Outdoor and Adventure Activities", 2, "PE 2", 2, "1st Semester"],
  // Year 2 — 2nd Semester (26 units)
  ["CCCS 105", "INFORMATION MANAGEMENT 1", 3, "CCCS 104, CSAM 212", 2, "2nd Semester"],
  ["CSAC 223", "ROBOTICS", 3, "CSAC 212", 2, "2nd Semester"],
  ["CSAM 221", "PROBABILITY AND STATISTICS IN COMPUTER SCIENCE", 3, "CSAM 211, CSAM 212", 2, "2nd Semester"],
  ["CSAC 224", "MACHINE LEARNING", 3, "CSAC 212", 2, "2nd Semester"],
  ["CS 212", "ALGORITHMS & COMPLEXITY", 3, "CSAM 212, CCCS 104", 2, "2nd Semester"],
  ["CSAC 225", "DIGITAL IMAGE PROCESSING", 3, "CSAM 212, CS 214", 2, "2nd Semester"],
  ["CS 226", "NETWORKS AND COMMUNICATION", 3, "CS 215", 2, "2nd Semester"],
  ["GE 9", "THE LIFE AND WORKS OF RIZAL", 3, "NONE", 2, "2nd Semester"],
  ["PE 4", "PHYSICAL ACTIVITIES TOWARDS HEALTH AND FITNESS 4 (PATHFit 4): Menu of Dance, Sports, Martial Arts, Group Exercise, Outdoor and Adventure Activities", 2, "PE 3", 2, "2nd Semester"],
  // Year 3 — 1st Semester (25 units)
  ["CCCS 106", "APPLICATION DEVELOPMENT AND EMERGING TECHNOLOGIES", 3, "CCCS 105", 3, "1st Semester"],
  ["CS 317", "AUTOMATA THEORY AND FORMAL LANGUAGES", 3, "CS 212", 3, "1st Semester"],
  ["CS 318", "ARCHITECTURE AND ORGANIZATION", 3, "CS 226", 3, "1st Semester"],
  ["CS 319", "INFORMATION ASSURANCE AND SECURITY", 3, "CCCS 105", 3, "1st Semester"],
  ["CS 3110", "SOFTWARE ENGINEERING 1", 3, "CCCS 105, CS 212", 3, "1st Semester"],
  ["CSAC 3211", "METHODS OF RESEARCH", 3, "CSAM 221", 3, "1st Semester"],
  ["CSAC 317", "DIGITAL FORENSICS", 3, "CS 226", 3, "1st Semester"],
  ["CSAC 3210", "ENGLISH PROFICIENCY PROGRAM", 1, "3rd Year Standing", 3, "1st Semester"],
  ["GE 5", "PURPOSIVE COMMUNICATION", 3, "NONE", 3, "1st Semester"],
  // Year 3 — 2nd Semester (24 units)
  ["CS 3212", "PROGRAMMING LANGUAGES", 3, "CS 317", 3, "2nd Semester"],
  ["CS 3213", "SOFTWARE ENGINEERING 2", 3, "CS 3110", 3, "2nd Semester"],
  ["CS 3214", "COMPUTER SCIENCE THESIS 1", 3, "3rd Year Standing", 3, "2nd Semester"],
  ["CS 3215", "HUMAN COMPUTER INTERACTION", 3, "CCCS 106, CS 3110", 3, "2nd Semester"],
  ["PE-EL 1", "PROFESSIONAL ELECTIVE 1", 3, "", 3, "2nd Semester"],
  ["PE-EL 2", "PROFESSIONAL ELECTIVE 2", 3, "", 3, "2nd Semester"],
  ["GE ELECT 7", "INDIGENOUS CREATIVE CRAFTS", 3, "NONE", 3, "2nd Semester"],
  ["GE ELECT 8", "READING VISUAL ART", 3, "NONE", 3, "2nd Semester"],
  // Year 4 — 1st Semester (9 units)
  ["CS 4116", "SOCIAL ISSUES & PROFESSIONAL PRACTICE 1", 3, "CS 3213", 4, "1st Semester"],
  ["CS 4117", "COMPUTER SCIENCE THESIS 2", 3, "CS 3214", 4, "1st Semester"],
  ["PE-EL 3", "PROFESSIONAL ELECTIVE 3", 3, "", 4, "1st Semester"],
  // Year 4 — 2nd Semester (3 units)
  ["CS 4218", "OJT TRAINING/PRACTICUM (162 HRS)", 3, "4th Yr Standing", 4, "2nd Semester"],
];

const BSCS_ELECTIVES = [
  // Computer Science Electives pool (fill PROFESSIONAL ELECTIVE 1-3)
  ["CSEC 1", "MODELING AND SIMULATION", 3, "CSAM 211, CSAM 221", 3, "1st Semester"],
  ["CSEC 2", "COMPUTER GRAPHICS", 3, "CSAM 212, CSAC 225", 3, "1st Semester"],
  ["CSEC 3", "CLOUD COMPUTING", 3, "CS 318", 3, "1st Semester"],
  ["CSEC 4", "INTERNET OF THINGS", 3, "CS 318, CSAC 223", 3, "1st Semester"],
  ["CSEC 5", "COMPUTER VISION", 3, "CSAC 225, CSAC 224", 3, "1st Semester"],
  ["CSEC 6", "NATURAL LANGUAGE PROCESSING", 3, "CSAM 221, CSAC 224", 3, "1st Semester"],
  ["CSEC 7", "PARALLEL AND DISTRIBUTED COMPUTING", 3, "CS 318", 3, "1st Semester"],
];

const BSIS = [
  // Year 1 — 1st Semester (23 units)
  ["CCIS 101", "INTRODUCTION TO COMPUTING", 3, "NONE", 1, "1st Semester"],
  ["CCIS 102", "COMPUTER PROGRAMMING 1", 3, "NONE", 1, "1st Semester"],
  ["IS 111", "ORGANIZATION AND MANAGEMENT CONCEPTS", 3, "NONE", 1, "1st Semester"],
  ["GE 4", "MATHEMATICS IN THE MODERN WORLD", 3, "NONE", 1, "1st Semester"],
  ["GE 1", "UNDERSTANDING THE SELF", 3, "NONE", 1, "1st Semester"],
  ["GE 2", "READINGS IN PHILIPPINE HISTORY", 3, "NONE", 1, "1st Semester"],
  ["PE 1", "PHYSICAL ACTIVITIES TOWARD HEALTH AND FITNESS 1 (PATHFit 1): MOVEMENT COMPETENCY TRAINING", 2, "NONE", 1, "1st Semester"],
  ["NSTP 1", "NATIONAL SERVICE TRAINING PROGRAM 1", 3, "NONE", 1, "1st Semester"],
  // Year 1 — 2nd Semester (26 units)
  ["CCIS 103", "COMPUTER PROGRAMMING 2", 3, "CCIS 102", 1, "2nd Semester"],
  ["IS 121", "FUNDAMENTALS OF IS", 3, "CCIS 101", 1, "2nd Semester"],
  ["IS 123", "PROFESSIONAL ISSUES IN IS", 3, "CCIS 101", 1, "2nd Semester"],
  ["IS 124", "BUSINESS PROCESS MANAGEMENT", 3, "IS 111", 1, "2nd Semester"],
  ["ISA 121", "DISCRETE MATHEMATICS", 3, "CCIS 101", 1, "2nd Semester"],
  ["GE 5", "PURPOSIVE COMMUNICATION", 3, "NONE", 1, "2nd Semester"],
  ["GE 3", "THE CONTEMPORARY WORLD", 3, "NONE", 1, "2nd Semester"],
  ["PE 2", "PHYSICAL ACTIVITIES TOWARD HEALTH AND FITNESS 2 (PATHFit 2): EXERCISE-BASED FITNESS ACTIVITIES", 2, "PE 1", 1, "2nd Semester"],
  ["NSTP 2", "NATIONAL SERVICE TRAINING PROGRAM 2", 3, "NSTP 1", 1, "2nd Semester"],
  // Year 2 — 1st Semester (26 units)
  ["CCIS 104", "DATA STRUCTURES AND ALGORITHMS", 3, "CCIS 103", 2, "1st Semester"],
  ["CCIS 105", "INFORMATION MANAGEMENT 1", 3, "IS 111, ISA 121", 2, "1st Semester"],
  ["IS 214", "IT INFRASTRUCTURE AND NETWORK TECHNOLOGIES", 3, "CCIS 101", 2, "1st Semester"],
  ["ISA 211", "BUSINESS PROCESS OUTSOURCING", 3, "IS 124", 2, "1st Semester"],
  ["ISA 213", "ACCOUNTING FOR ITE", 3, "NONE", 2, "1st Semester"],
  ["GE 6", "ART APPRECIATION", 3, "NONE", 2, "1st Semester"],
  ["GE 7", "SCIENCE, TECHNOLOGY AND SOCIETY", 3, "NONE", 2, "1st Semester"],
  ["PE 3", "PHYSICAL ACTIVITIES TOWARD HEALTH AND FITNESS 3 (PATHFit 3): Menu of Dance, Sports, Martial Arts, Group Exercise, Outdoor and Adventure Activities", 2, "PE 2", 2, "1st Semester"],
  ["GE ELECT 4", "GENDER & SOCIETY", 3, "NONE", 2, "1st Semester"],
  // Year 2 — 2nd Semester (26 units)
  ["IS 225", "SYSTEMS ANALYSIS AND DESIGN", 3, "IS 111", 2, "2nd Semester"],
  ["IS 226", "FINANCIAL MANAGEMENT", 3, "IS 124, ISA 213", 2, "2nd Semester"],
  ["ISA 221", "HUMAN COMPUTER INTERACTION", 3, "CCIS 101", 2, "2nd Semester"],
  ["ISA 224", "INFORMATION MANAGEMENT 2", 3, "CCIS 105", 2, "2nd Semester"],
  ["ISA 225", "BUSINESS INTELLIGENCE", 3, "ISA 213", 2, "2nd Semester"],
  ["IS ELECT 1", "IS ELECTIVE 1", 3, "", 2, "2nd Semester"],
  ["GE 8", "ETHICS", 3, "NONE", 2, "2nd Semester"],
  ["GE 9", "THE LIFE AND WORKS OF RIZAL", 3, "NONE", 2, "2nd Semester"],
  ["PE 4", "PHYSICAL ACTIVITIES TOWARD HEALTH AND FITNESS 4 (PATHFit 4): Menu of Dance, Sports, Group Exercise, Outdoor and Adventure Activities", 2, "PE 3", 2, "2nd Semester"],
  // Year 3 — 1st Semester (24 units)
  ["IS 317", "ENTERPRISE ARCHITECTURE", 3, "IS 214, IS 225", 3, "1st Semester"],
  ["IS 319", "QUANTITATIVE METHODS", 3, "3rd Yr Standing", 3, "1st Semester"],
  ["IS 3110", "IS PROJECT MANAGEMENT 1", 3, "IS 225, IS 226", 3, "1st Semester"],
  ["ISA 316", "MULTIMEDIA SYSTEMS", 3, "NONE", 3, "1st Semester"],
  ["ISA 311", "ENTERPRISE RESOURCE PLANNING", 3, "IS 226", 3, "1st Semester"],
  ["ISA 318", "METHODS OF RESEARCH IN COMPUTING", 3, "IS 225", 3, "1st Semester"],
  ["IS ELECT 2", "IS ELECTIVE 2", 3, "", 3, "1st Semester"],
  ["GE ELECT 7", "INDIGENOUS CREATIVE CRAFTS", 3, "NONE", 3, "1st Semester"],
  // Year 3 — 2nd Semester (22 units)
  ["CCIS 106", "APPLICATION DEVELOPMENT AND EMERGING TECHNOLOGIES", 3, "3rd Yr Standing", 3, "2nd Semester"],
  ["ISA 321", "BUSINESS PROCESS PROGRAMMING", 3, "ISA 311", 3, "2nd Semester"],
  ["IS 3211", "EVALUATION OF BUSINESS PERFORMANCE", 3, "IS 124, ISA 225", 3, "2nd Semester"],
  ["IS 3212", "CAPSTONE PROJECT 1", 3, "3rd Yr Standing", 3, "2nd Semester"],
  ["ISA 329", "IT SECURITY AND MANAGEMENT", 3, "IS 111", 3, "2nd Semester"],
  ["ISA 3212", "IT AUDIT AND CONTROLS", 3, "IS 317", 3, "2nd Semester"],
  ["ISA 3213", "ENGLISH PROFICIENCY PROGRAM", 1, "NONE", 3, "2nd Semester"],
  ["IS ELECT 3", "IS ELECTIVE 3", 3, "", 3, "2nd Semester"],
  // Year 4 — 1st Semester (12 units)
  ["IS 4113", "IS STRATEGY, MANAGEMENT AND ACQUISITION", 3, "IS 124, ISA 3212", 4, "1st Semester"],
  ["IS 4114", "CAPSTONE PROJECT 2", 3, "IS 3212", 4, "1st Semester"],
  ["IS ELECT 4", "IS ELECTIVE 4", 3, "", 4, "1st Semester"],
  ["GE ELECT 8", "READING VISUAL ART", 3, "NONE", 4, "1st Semester"],
  // Year 4 — 2nd Semester (9 units)
  ["IS 4215", "IS PRACTICUM (486 HOURS)", 9, "4th Year Standing", 4, "2nd Semester"],
];

const BSIS_ELECTIVES = [
  // Possible IS Electives pool (fill IS ELECTIVE 1-4)
  ["IS ELECT 221", "DIGITAL MARKETING", 3, "CCIS 101", 2, "1st Semester"],
  ["IS ELECT 222", "TECHNOPRENEURSHIP", 3, "2nd Yr Standing", 2, "1st Semester"],
  ["IS ELECT 3121", "DISTRIBUTED DATABASE MANAGEMENT", 3, "ISA 224", 3, "1st Semester"],
  ["IS ELECT 3122", "ADVANCED HUMAN COMPUTER INTERACTION", 3, "ISA 221", 3, "1st Semester"],
  ["IS ELECT 3123", "BUSINESS APPLICATION DEVELOPMENT", 3, "CCIS 105", 3, "1st Semester"],
  ["IS ELECT 411", "IS PROJECT MANAGEMENT 2", 3, "4th Yr Standing", 4, "1st Semester"],
  ["IS ELECT 412", "CUSTOMER RELATIONSHIP MANAGEMENT", 3, "4th Yr Standing", 4, "1st Semester"],
];

const BLIS = [
  // Year 1 — 1st Semester (23 units)
  ["LIS 111", "INTRODUCTION TO LIBRARY AND INFORMATION SCIENCE", 3, "NONE", 1, "1st Semester"],
  ["LIEC 111", "SCHOOL/ ACADEMIC LIBRARIANSHIP", 3, "NONE", 1, "1st Semester"],
  ["LIA 111", "OPERATING SYSTEM", 3, "NONE", 1, "1st Semester"],
  ["GE 1", "UNDERSTANDING THE SELF", 3, "NONE", 1, "1st Semester"],
  ["GE 2", "READING IN THE PHILIPPINE HISTORY", 3, "NONE", 1, "1st Semester"],
  ["GE 5", "PURPOSIVE COMMUNICATION", 3, "NONE", 1, "1st Semester"],
  ["PE 1", "PHYSICAL ACTIVITIES TOWARD HEALTH AND FITNESS 1 (PATHFit 1): MOVEMENT COMPETENCY TRAINING", 2, "NONE", 1, "1st Semester"],
  ["NSTP 1", "NATIONAL SERVICE TRAINING PROGRAM 1", 3, "NONE", 1, "1st Semester"],
  // Year 1 — 2nd Semester (24 units)
  ["LIS 122", "COLLECTION MANAGEMENT OF INFORMATION RESOURCES", 3, "LIS 111", 1, "2nd Semester"],
  ["LIEC 122", "SPECIAL/ PUBLIC LIBRARIANSHIP", 3, "NONE", 1, "2nd Semester"],
  ["LIS 123", "PROGRAMMING FUNDAMENTALS", 3, "LIA 111", 1, "2nd Semester"],
  ["LIA 122", "ENGLISH PROFICIENCY PROGRAM", 1, "NONE", 1, "2nd Semester"],
  ["GE 3", "THE CONTEMPORARY WORLD", 3, "NONE", 1, "2nd Semester"],
  ["GE 4", "MATHEMATICS IN THE MODERN WORLD", 3, "NONE", 1, "2nd Semester"],
  ["GE 8", "ETHICS", 3, "NONE", 1, "2nd Semester"],
  ["PE 2", "PHYSICAL ACTIVITIES TOWARD HEALTH AND FITNESS 2 (PATHFit 2): EXERCISE-BASED FITNESS ACTIVITIES", 2, "PE 1", 1, "2nd Semester"],
  ["NSTP 2", "NATIONAL SERVICE TRAINING PROGRAM 2", 3, "NSTP 1", 1, "2nd Semester"],
  // Year 2 — 1st Semester (26 units)
  ["LIS 214", "INFORMATION RESOURCES AND SERVICES I", 3, "LIS 122", 2, "1st Semester"],
  ["LIS 215", "ORGANIZATION OF INFORMATION RESOURCES I", 3, "LIS 122", 2, "1st Semester"],
  ["LIS 216", "INFORMATION PROCESSING AND HANDLING IN LIBRARIES AND INFORMATION CENTERS", 3, "NONE", 2, "1st Semester"],
  ["LIS 217", "DATABASE DESIGN FOR LIBRARIES", 3, "NONE", 2, "1st Semester"],
  ["LIEC 213", "PRESERVATION OF INFORMATION RESOURCES", 3, "NONE", 2, "1st Semester"],
  ["GE 6", "ART APPRECIATION", 3, "NONE", 2, "1st Semester"],
  ["GE 7", "SCIENCE, TECHNOLOGY AND SOCIETY", 3, "NONE", 2, "1st Semester"],
  ["GE ELECT 4", "GENDER & SOCIETY", 3, "NONE", 2, "1st Semester"],
  ["PE 3", "PATHFit 3: MENU OF DANCE, SPORTS, MARTIAL ARTS, GROUP EXERCISE, OUTDOOR AND ADVENTURE ACTIVITIES", 2, "PE 2", 2, "1st Semester"],
  // Year 2 — 2nd Semester (26 units)
  ["LIS 228", "INFORMATION RESOURCES AND SERVICES II", 3, "LIS 214", 2, "2nd Semester"],
  ["LIS 229", "ORGANIZATION OF INFORMATION RESOURCES II", 3, "LIS 215", 2, "2nd Semester"],
  ["LIS 2210", "DIGITAL LIBRARIES AND RESOURCES", 3, "LIS 216", 2, "2nd Semester"],
  ["LIA 223", "INTRODUCTION TO MUSEUM STUDIES", 3, "NONE", 2, "2nd Semester"],
  ["LIA 224", "PROBABILITY AND STATISTICS IN LIBRARY AND INFORMATION SCIENCE", 3, "NONE", 2, "2nd Semester"],
  ["LIEC 224", "PHILOSOPHIES AND PRINCIPLES OF TEACHING", 3, "NONE", 2, "2nd Semester"],
  ["GE 9", "THE LIFE AND WORKS OF RIZAL", 3, "NONE", 2, "2nd Semester"],
  ["GE ELECT 7", "INDIGENOUS CREATIVE CRAFTS", 3, "NONE", 2, "2nd Semester"],
  ["PE 4", "PATHFit 4: MENU OF DANCE, SPORTS, GROUP EXERCISE, OUTDOOR AND ADVENTURE ACTIVITIES", 2, "PE 3", 2, "2nd Semester"],
  // Year 3 — 1st Semester (24 units)
  ["LIS 3111", "INDEXING AND ABSTRACTING", 3, "LIS 229", 3, "1st Semester"],
  ["LIS 3112", "MANAGEMENT OF LIBRARIES AND INFORMATION CENTERS I", 3, "LIS 214", 3, "1st Semester"],
  ["LIS 3113", "INTRODUCTION TO RECORDS MANAGEMENT AND ARCHIVES", 3, "NONE", 3, "1st Semester"],
  ["LIS 3114", "INFORMATION LITERACY", 3, "LIS 229", 3, "1st Semester"],
  ["LIS 3115", "SYSTEMS ANALYSIS AND DESIGN IN LIBRARIES AND INFORMATION CENTERS", 3, "LIS 123", 3, "1st Semester"],
  ["LIA 315", "PLATFORM SECURITY", 3, "LIS 3116", 3, "1st Semester"],
  ["LIA 316", "QUANTITATIVE METHODS", 3, "LIA 223", 3, "1st Semester"],
  ["LIEC 315", "EDUCATIONAL TECHNOLOGY", 3, "NONE", 3, "1st Semester"],
  // Year 3 — 2nd Semester (24 units)
  ["LIS 3216", "LIBRARY MATERIALS FOR CHILDREN AND YOUNG ADULTS", 3, "LIS 122", 3, "2nd Semester"],
  ["LIS 3217", "WEB TECHNOLOGIES IN LIBRARIES AND INFORMATION CENTERS", 3, "LIS 216", 3, "2nd Semester"],
  ["LIS 3218", "THESIS I", 3, "3rd Yr Standing", 3, "2nd Semester"],
  ["LIEC 326", "FOREIGN LANGUAGE", 3, "NONE", 3, "2nd Semester"],
  ["LIEC 327", "INDIGENOUS KNOWLEDGE AND MULTI-CULTURALISM", 3, "NONE", 3, "2nd Semester"],
  ["LIA 327", "MULTIMEDIA SYSTEMS", 3, "NONE", 3, "2nd Semester"],
  ["LIA 328", "MANAGEMENT OF LIBRARIES AND INFORMATION CENTERS II", 3, "LIS 3112", 3, "2nd Semester"],
  ["GE ELECT 8", "READING VISUAL ART", 3, "NONE", 3, "2nd Semester"],
  // Year 4 — 1st Semester (9 units)
  ["LIS 4119", "THESIS II", 3, "4th Yr Standing", 4, "1st Semester"],
  ["LIA 419", "LIS REVIEW 1", 3, "4th Yr Standing/ LIA 4110", 4, "1st Semester"],
  ["LIA 4110", "LIS REVIEW 2", 3, "4th Yr Standing/ LIA 419", 4, "1st Semester"],
  // Year 4 — 2nd Semester (8 units)
  ["LIS 4220", "LIBRARY PRACTICE 1 (216 HRS)", 4, "LIS 4119, LIS 4221", 4, "2nd Semester"],
  ["LIS 4221", "LIBRARY PRACTICE 2 (216 HRS)", 4, "LIS 4119, LIS 4220", 4, "2nd Semester"],
];

const PROGRAMS = [
  { programId: "BSIT", rows: [...BSIT, ...BSIT_ELECTIVES] },
  { programId: "BSCS", rows: [...BSCS, ...BSCS_ELECTIVES] },
  { programId: "BSIS", rows: [...BSIS, ...BSIS_ELECTIVES] },
  { programId: "BLIS", rows: BLIS },
];

// ---------------------------------------------------------------------------
// Fake-but-plausible extra data so syllabus generation works immediately.
// ---------------------------------------------------------------------------

function titleCaseWords(text) {
  return text
    .toLowerCase()
    .replace(/pathfit/g, "PATHFit")
    .replace(/\bit\b/g, "IT")
    .replace(/\bis\b/g, "IS")
    .replace(/\blis\b/g, "LIS")
    .replace(/\bojt\b/g, "OJT")
    .replace(/\bihc\b/g, "IHC")
    .replace(/\bihot\b/g, "IoT")
    .replace(/\bai\b/g, "AI")
    .replace(/(^|\s|[-(/])([a-z])/g, (_, p, c) => p + c.toUpperCase());
}

// One-sentence placeholder description. The registrar should replace these
// with official catalog descriptions later — they exist only so the syllabus
// "Course Description" field has something sane to render.
function fakeDescription(code, title) {
  const clean = titleCaseWords(title.split("(")[0].trim().replace(/\s+/g, " "));
  if (/^PE\b|^PATHFit/.test(title)) {
    return `${clean} is a physical education course that develops movement competency, fitness, and healthy lifelong habits.`;
  }
  if (/^NSTP/.test(title)) {
    return `${clean} is a national service training course that builds civic consciousness, community engagement, and defense preparedness.`;
  }
  if (/OJT|PRACTICUM/.test(title)) {
    return `${clean} is a supervised work-based learning experience where students apply program competencies in an actual industry setting.`;
  }
  if (/ELECTIVE/i.test(title)) {
    return `${clean} is an elective course; the specific offering under this slot is chosen from the approved elective pool of the program.`;
  }
  if (/THESIS|CAPSTONE/.test(title)) {
    return `${clean} is a culminating course where students plan and execute a substantial research or development project under faculty supervision.`;
  }
  return `${clean} covers the fundamental concepts, methods, and tools of the subject and prepares students for more advanced coursework in ${titleCaseWords(title.replace(/\(.*?\)/g, "").split(" ").slice(0, 4).join(" "))}.`;
}

// Heuristic Lec/Lab hours: prospects have no hour data. 1 unit = 1 hour/week
// lecture by default; practice-heavy courses get a lab share instead.
const LAB_HINTS =
  /PROGRAMMING|LABORATORY|NETWORK|MULTIMEDIA|ROBOTICS|GRAPHICS|IMAGE PROCESSING|DATA STRUCTURES|WEB SYSTEMS|PLATFORM|EMBEDDED|IOT|SECURITY|FORENSIC|DATABASE|OPERATING SYSTEM|MOBILE|INTEGRATIVE|APPLICATION DEVELOPMENT|MACHINE LEARNING|CLOUD|SIMULATION|VISION|NLP|LIBRARY PRACTICE|DIGITAL|INFORMATION PROCESSING|BUSINESS PROCESS PROGRAMMING|SYSTEMS ADMINISTRATION|OBJECT ORIENTED/i;

function classComponentsFor(code, title, units) {
  if (/^PE\b|^PE-|PATHFit|^NSTP/i.test(title + " " + code)) {
    return [{ type: "LECTURE", hours: units }]; // PE/NSTP are activity-based, no lab
  }
  if (/OJT|PRACTICUM/.test(title)) {
    return [{ type: "LECTURE", hours: units }];
  }
  if (LAB_HINTS.test(title)) {
    const lec = Math.max(1, Math.ceil(units / 3));
    const lab = Math.max(1, units - lec);
    return [
      { type: "LECTURE", hours: lec },
      { type: "LAB", hours: lab },
    ];
  }
  return [{ type: "LECTURE", hours: units }];
}

function normalizePrereq(raw) {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s || /^none$/i.test(s)) return null;
  return s;
}

// ---------------------------------------------------------------------------
// Import
// ---------------------------------------------------------------------------

function verifyTotals() {
  // Sanity check: per program/year/semester unit sums must match the
  // "TOTAL UNITS" printed on the prospectus pages (elective pool pages have
  // no printed total and are excluded).
  const expected = {
    BSIT: { "1|1st Semester": 26, "1|2nd Semester": 26, "2|1st Semester": 26, "2|2nd Semester": 26, "3|1st Semester": 25, "3|2nd Semester": 18, "4|1st Semester": 6, "4|2nd Semester": 9 },
    BSCS: { "1|1st Semester": 23, "1|2nd Semester": 23, "2|1st Semester": 26, "2|2nd Semester": 26, "3|1st Semester": 25, "3|2nd Semester": 24, "4|1st Semester": 9, "4|2nd Semester": 3 },
    BSIS: { "1|1st Semester": 23, "1|2nd Semester": 26, "2|1st Semester": 26, "2|2nd Semester": 26, "3|1st Semester": 24, "3|2nd Semester": 22, "4|1st Semester": 12, "4|2nd Semester": 9 },
    BLIS: { "1|1st Semester": 23, "1|2nd Semester": 24, "2|1st Semester": 26, "2|2nd Semester": 26, "3|1st Semester": 24, "3|2nd Semester": 24, "4|1st Semester": 9, "4|2nd Semester": 8 },
  };
  const problems = [];
  // Elective-pool courses (ITEC/CSEC/IS ELECT/PE-EL) are excluded from the
  // sums; the slot placeholders (ELECT n, PE-EL n, IS ELECT n) ARE counted
  // because the prospectus prints them inside the semester totals.
  const isElectivePool = (code) => /^(ITEC|CSEC|IS ELECT \d\d)/.test(code);
  for (const { programId, rows } of PROGRAMS) {
    const sums = {};
    const core = rows.filter((r) => !isElectivePool(r[0]));
    for (const [, , units, , year, sem] of core) {
      const key = `${year}|${sem}`;
      sums[key] = (sums[key] || 0) + units;
    }
    for (const [key, total] of Object.entries(expected[programId])) {
      if ((sums[key] || 0) !== total) {
        problems.push(`${programId} ${key}: extracted ${sums[key] || 0} != prospectus ${total}`);
      }
    }
  }
  return problems;
}

async function findOrCreateCurriculum(programId) {
  const existing = await prisma.curriculum.findFirst({
    where: { name: CURRICULUM_NAME, programId },
  });
  if (existing) return { curriculum: existing, created: false };
  const curriculum = await prisma.curriculum.create({
    data: { name: CURRICULUM_NAME, programId },
  });
  return { curriculum, created: true };
}

async function importProgram({ programId, rows }) {
  const program = await prisma.program.findUnique({ where: { id: programId } });
  if (!program) throw new Error(`Program ${programId} not found. Run seed or create it first.`);

  const { curriculum, created: curriculumCreated } = await findOrCreateCurriculum(programId);

  let coursesCreated = 0;
  let coursesUpdated = 0;
  let linksCreated = 0;
  let linksUpdated = 0;

  for (const [code, title, units, prereq, year, semester] of rows) {
    const components = classComponentsFor(code, title, units);
    const description = fakeDescription(code, title);

    // Courses has no unique constraint on courseCode, so upsert-by-code is
    // not possible — resolve manually. Shared courses (GE/PE/NSTP and any
    // code that already exists from another curriculum) are reused, not
    // duplicated.
    let course = await prisma.courses.findFirst({ where: { courseCode: code } });
    if (course) {
      course = await prisma.courses.update({
        where: { id: course.id },
        data: { title, units },
      });
      coursesUpdated++;
    } else {
      course = await prisma.courses.create({
        data: { courseCode: code, title, units },
      });
      coursesCreated++;
    }

    for (const component of components) {
      await prisma.classComponent.upsert({
        where: { courseId_type: { courseId: course.id, type: component.type } },
        update: { hours: component.hours },
        create: { courseId: course.id, type: component.type, hours: component.hours },
      });
    }

    const prerequisites = normalizePrereq(prereq);
    const existingLink = await prisma.curriculumCourse.findUnique({
      where: { curriculumId_courseId: { curriculumId: curriculum.id, courseId: course.id } },
      select: { id: true },
    });
    if (existingLink) {
      await prisma.curriculumCourse.update({
        where: { id: existingLink.id },
        data: { yearLevel: [year], semester, courseDescription: description, prerequisites },
      });
      linksUpdated++;
    } else {
      await prisma.curriculumCourse.create({
        data: {
          curriculumId: curriculum.id,
          courseId: course.id,
          yearLevel: [year],
          semester,
          courseDescription: description,
          prerequisites,
        },
      });
      linksCreated++;
    }
  }

  return {
    programId,
    curriculumId: curriculum.id,
    total: rows.length,
    curriculumCreated,
    coursesCreated,
    coursesUpdated,
    linksCreated,
    linksUpdated,
  };
}

async function main() {
  const problems = verifyTotals();
  if (problems.length > 0) {
    console.error("Unit totals do not match the prospectus, aborting:");
    for (const p of problems) console.error("  -", p);
    process.exit(1);
  }

  const totalRows = PROGRAMS.reduce((n, p) => n + p.rows.length, 0);
  console.log(`Prospectus 2023 import: ${PROGRAMS.length} programs, ${totalRows} course rows`);
  if (DRY_RUN) console.log("(dry run — no writes)\n");

  if (DRY_RUN) {
    for (const { programId, rows } of PROGRAMS) {
      console.log(`\n[${programId}] ${rows.length} courses`);
      for (const [code, title, units, prereq, year, sem] of rows) {
        const comps = classComponentsFor(code, title, units)
          .map((c) => `${c.type}:${c.hours}`)
          .join("+");
        const pr = prereq && !/^none$/i.test(prereq) ? ` prereq="${prereq}"` : "";
        console.log(`  Y${year} ${sem.padEnd(12)} ${code.padEnd(14)} ${units}u [${comps}]${pr} ${title}`);
      }
    }
    return;
  }

  if (REPLACE) {
    const names = PROGRAMS.map((p) => p.programId);
    const olds = await prisma.curriculum.findMany({
      where: { name: CURRICULUM_NAME, programId: { in: names } },
      select: { id: true, programId: true, _count: { select: { courses: true } } },
    });
    for (const c of olds) {
      // Only unlink/delete courses that are exclusively in this curriculum.
      const exclusive = await prisma.courses.findMany({
        where: { curriculum: { every: { id: c.id } } },
        select: { id: true },
      });
      await prisma.curriculumCourse.deleteMany({ where: { curriculumId: c.id } });
      if (exclusive.length > 0) {
        await prisma.courses.deleteMany({ where: { id: { in: exclusive.map((x) => x.id) } } });
      }
      await prisma.curriculum.delete({ where: { id: c.id } });
      console.log(`replaced curriculum for ${c.programId} (${c._count.courses} links, ${exclusive.length} exclusive courses removed)`);
    }
  }

  const results = [];
  for (const programData of PROGRAMS) {
    results.push(await importProgram(programData));
  }

  console.log("\nImported:");
  for (const r of results) {
    console.log(
      `  ${r.programId}: curriculum ${r.curriculumId}${r.curriculumCreated ? " (created)" : ""} — ${r.coursesCreated} courses created, ${r.coursesUpdated} reused, ${r.linksCreated} links added, ${r.linksUpdated} refreshed`,
    );
  }
  console.log("\nDone. Course descriptions are placeholders — replace with official catalog text when available.");
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
