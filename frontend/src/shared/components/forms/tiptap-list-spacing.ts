import type { Editor } from "@tiptap/core";
import { getImportedListDisplayOrigin } from "@/shared/utils/rich-text";

export function getCurrentListSpacing(editor: Editor) {
  const { $from } = editor.state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth);
    if (!["orderedList", "bulletList"].includes(node.type.name)) continue;
    const position = $from.before(depth);
    const origin = node.attrs.importedListorigin ?? (depth === 1 ? getImportedListDisplayOrigin(editor.getHTML()) : 0);
    const indent = node.attrs.importedListindent;
    const hanging = node.attrs.importedListhanging ?? 18;
    const element = editor.view.nodeDOM(position);
    const style = element instanceof HTMLElement ? getComputedStyle(element) : null;
    const marker = indent == null ? parseFloat(style?.marginLeft || "0") * 0.75 || 0 : indent - hanging - origin;
    const text = indent == null ? marker + (parseFloat(style?.paddingLeft || "24") * 0.75 || 18) : indent - origin;
    return { node, position, origin: Number(origin), marker, text };
  }
  return null;
}

export function applyListSpacing(editor: Editor, target: NonNullable<ReturnType<typeof getCurrentListSpacing>>, marker: number, text: number) {
  if (!editor.isEditable || editor.isDestroyed || editor.state.doc.nodeAt(target.position) !== target.node) return false;
  if (![marker, text].every(Number.isFinite) || marker < -720 || marker > 720 || text < 0 || text > 720 || text < marker) return false;
  const indent = text + target.origin;
  if (!Number.isFinite(indent) || Math.abs(indent) > 2000) return false;
  editor.view.dispatch(editor.state.tr.setNodeMarkup(target.position, undefined, {
    ...target.node.attrs,
    importedListindent: indent,
    importedListhanging: text - marker,
    importedListorigin: target.origin,
  }));
  return true;
}
