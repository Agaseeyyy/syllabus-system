import { toast as sonnerToast } from "sonner";

export function useToast() {
  return {
    toast: (props: { title?: string; description?: string; variant?: string }) => {
      const msg = props.title ?? props.description ?? "";
      if (props.variant === "destructive") sonnerToast.error(msg);
      else sonnerToast(msg);
    },
  };
}
