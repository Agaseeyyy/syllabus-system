"use client";

import * as React from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

type Structure = {
  variables: { name: string; locked: boolean }[];
  loops: {
    name: string;
    fields: { name: string; locked: boolean }[];
  }[];
};

type StructureConfigPanelProps = {
  structure: Structure;
  lockedFields: Record<string, string>;
};

export function StructureConfigPanel({
  structure: initialStructure,
  lockedFields: initialLockedFields,
}: StructureConfigPanelProps) {
  // We keep mock state so the UI responds
  const [structure, setStructure] = React.useState<Structure>(initialStructure);
  const [lockedFields, setLockedFields] = React.useState<Record<string, string>>(initialLockedFields);

  const toggleVariableLock = (varName: string, locked: boolean) => {
    setStructure((prev) => ({
      ...prev,
      variables: prev.variables.map((v) =>
        v.name === varName ? { ...v, locked } : v
      ),
    }));
    if (!locked) {
      setLockedFields((prev) => {
        const next = { ...prev };
        delete next[varName];
        return next;
      });
    }
  };

  const handleFieldValueChange = (varName: string, value: string) => {
    setLockedFields((prev) => ({ ...prev, [varName]: value }));
  };

  return (
    <div className="rounded-md border bg-card">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="w-[200px]">FIELD</TableHead>
            <TableHead className="w-[100px]">TYPE</TableHead>
            <TableHead className="w-[120px]">LOCKED</TableHead>
            <TableHead>SYSTEM VALUE</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {structure.variables.map((v) => (
            <TableRow key={v.name}>
              <TableCell className="font-medium align-middle">
                {v.name}
              </TableCell>
              <TableCell className="align-middle">
                <Badge variant="outline" className="font-mono text-[10px] text-muted-foreground uppercase">
                  Text
                </Badge>
              </TableCell>
              <TableCell className="align-middle">
                <Switch
                  checked={v.locked}
                  onCheckedChange={(c) => toggleVariableLock(v.name, c)}
                  aria-label={`Toggle lock for ${v.name}`}
                />
              </TableCell>
              <TableCell className="align-middle">
                {v.locked ? (
                  <Input
                    placeholder="Enter value..."
                    value={lockedFields[v.name] || ""}
                    onChange={(e) => handleFieldValueChange(v.name, e.target.value)}
                    className="h-8 shadow-none"
                  />
                ) : (
                  <span className="text-muted-foreground text-sm flex items-center h-8">
                    —
                  </span>
                )}
              </TableCell>
            </TableRow>
          ))}

          {structure.loops.map((loop) => (
            <React.Fragment key={loop.name}>
              <TableRow className="bg-muted/30">
                <TableCell className="font-medium">
                  {loop.name} <span className="text-muted-foreground text-xs ml-1">(loop)</span>
                </TableCell>
                <TableCell>
                  <Badge variant="outline" className="font-mono text-[10px] text-muted-foreground uppercase">
                    Loop
                  </Badge>
                </TableCell>
                <TableCell colSpan={2} className="text-muted-foreground text-xs italic align-middle">
                  Content handled via syllabus editor
                </TableCell>
              </TableRow>
              {loop.fields.map((f) => (
                <TableRow key={`${loop.name}-${f.name}`}>
                  <TableCell className="pl-8 text-sm text-muted-foreground">
                    └─ {f.name}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className="font-mono text-[10px] text-muted-foreground uppercase">
                      Text
                    </Badge>
                  </TableCell>
                  <TableCell colSpan={2} className="text-muted-foreground text-sm align-middle">
                    —
                  </TableCell>
                </TableRow>
              ))}
            </React.Fragment>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
