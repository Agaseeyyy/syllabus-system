"use client";

import { motion } from "motion/react";
import { cardItem } from "@/lib/animations";
import { IconFolderOpen } from "@tabler/icons-react";
import { Card, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import Link from "next/link";

export function CourseRepositoryCard() {
  return (
    <motion.div variants={cardItem} whileHover={{ y: -2, scale: 1.005 }} transition={{ duration: 0.2, ease: "easeOut" }}>
      <Link href="/program-chair/repository" className="block">
        <Card className="cursor-pointer border-border hover:border-primary/50 transition-colors duration-200 bg-card">
          <CardHeader className="flex flex-row items-center gap-4 py-5">
            <div className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-primary/10 border border-primary/20">
              <IconFolderOpen className="size-5 text-primary" />
            </div>
            <div>
              <CardTitle className="text-base font-semibold text-foreground">
                Course Repository
              </CardTitle>
              <CardDescription className="text-sm text-muted-foreground">
                Access master syllabi files
              </CardDescription>
            </div>
          </CardHeader>
        </Card>
      </Link>
    </motion.div>
  );
}
