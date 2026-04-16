"use client";

import { motion } from "motion/react";
import { Badge } from "@/components/ui/badge";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { SidebarTrigger } from "@/components/ui/sidebar";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import Link from "next/link";
import { PanelLeftOpen } from "lucide-react";
import { staggerContainer, cardItem } from "@/lib/animations";

interface DraftHeaderProps {
  sidebarContent: React.ReactNode;
}

export function DraftHeader({ sidebarContent }: DraftHeaderProps) {
  return (
    <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-background shrink-0">
      <div className="flex items-center gap-2 min-w-0">
        <SidebarTrigger className="-ml-1 shrink-0 text-muted-foreground hover:text-foreground" />

        <Sheet>
          <SheetTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="shrink-0 text-muted-foreground hover:text-foreground md:hidden"
              aria-label="Open syllabus structure"
            >
              <PanelLeftOpen />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-80 p-0">
            <SheetHeader className="sr-only">
              <SheetTitle>Syllabus Structure</SheetTitle>
            </SheetHeader>
            {sidebarContent}
          </SheetContent>
        </Sheet>

        <Badge
          variant="outline"
          className="font-mono text-[10px] font-bold shrink-0 border-border text-muted-foreground"
        >
          ITEC 321
        </Badge>

        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem>
              <Link
                className="text-base text-foreground font-bold truncate hover:text-muted-foreground transition-colors line-clamp-1 max-md:max-w-28"
                href="/instructors/syllabi-list"
              >
                Web Systems and Technologies
              </Link>
            </BreadcrumbItem>
            <BreadcrumbSeparator>/</BreadcrumbSeparator>
            <BreadcrumbItem>
              <BreadcrumbPage className="text-sm text-muted-foreground">
                Drafting
              </BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
      </div>

      {/* Action buttons stagger in */}
      <motion.div
        className="flex items-center gap-2 shrink-0"
        variants={staggerContainer}
        initial="hidden"
        animate="visible"
      >
        <motion.div variants={cardItem}>
          <Badge className="bg-chart-2/15 text-chart-2 border-chart-2/30 gap-1.5 text-xs font-medium hidden sm:flex">
            <span className="size-1.5 rounded-full bg-chart-2 inline-block animate-pulse" />
            AI Analysis Active
          </Badge>
        </motion.div>

        <motion.div variants={cardItem}>
          <Button variant="outline" className="text-xs">
            Preview
          </Button>
        </motion.div>

        <motion.div variants={cardItem}>
          <Button className="text-xs">
            Save Draft
          </Button>
        </motion.div>
      </motion.div>
    </div>
  );
}
