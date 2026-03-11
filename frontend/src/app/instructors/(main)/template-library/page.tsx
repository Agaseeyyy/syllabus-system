"use client";
import * as React from "react";
import { AppSidebar } from "@/components/app-sidebar";
import { SiteHeader } from "@/components/site-header";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import {
  TemplateDataTable,
  type TemplateItem,
} from "./components/TemplateDataTable";
import rawData from "./data.json";

const data = rawData as TemplateItem[];

type PageProps = {
  data: {};
};

export default function Page({ data: _pageData }: PageProps) {
  return (
    <>
      <TemplateDataTable data={data} />
    </>
  );
}
