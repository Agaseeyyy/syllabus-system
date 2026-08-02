"use client";

import { Badge } from "@/shared/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";

import type { SyllabiCard, TabCounts } from "@/shared/types/dashboard";
import { AnimatedCardGrid } from "./syllabi-tabs/syllabi-card-grid";

interface SyllabiTabsProps {
  cards: SyllabiCard[];
  counts: TabCounts;
}

export function SyllabiTabs({ cards, counts }: SyllabiTabsProps) {
  const drafts = cards.filter((c) => c.status === "Draft");
  const pending = cards.filter((c) => c.status === "Pending Review");

  return (
    <Tabs defaultValue="all">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold text-foreground">Recent Syllabi</h2>
        <TabsList className="hidden **:data-[slot=badge]:size-5 **:data-[slot=badge]:rounded-full **:data-[slot=badge]:bg-muted-foreground/30 **:data-[slot=badge]:px-1 @4xl/main:flex">
          <TabsTrigger value="all">All</TabsTrigger>
          <TabsTrigger value="drafts">
            Drafts <Badge variant="secondary">{counts.drafts}</Badge>
          </TabsTrigger>
          <TabsTrigger value="pending">
            Pending <Badge variant="secondary">{counts.pending}</Badge>
          </TabsTrigger>
        </TabsList>
      </div>

      <TabsContent value="all">
        <AnimatedCardGrid cards={cards} emptyMessage="No syllabi found." />
      </TabsContent>

      <TabsContent value="drafts">
        <AnimatedCardGrid cards={drafts} emptyMessage="No draft syllabi found." />
      </TabsContent>

      <TabsContent value="pending">
        <AnimatedCardGrid
          cards={pending}
          emptyMessage="No syllabi pending review."
        />
      </TabsContent>
    </Tabs>
  );
}
