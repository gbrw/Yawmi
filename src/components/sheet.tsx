import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function Sheet({
  title,
  description,
  trigger,
  children,
  className,
  open,
  onOpenChange,
}: {
  title: string;
  description: string;
  trigger: ReactNode;
  children: ReactNode;
  className?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  return (
    <Dialog.Root
      {...(open === undefined ? {} : { open })}
      {...(onOpenChange ? { onOpenChange } : {})}
    >
      <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="sheet-overlay" />
        <Dialog.Content
          className={twMerge(clsx("sheet-content", className))}
          dir="rtl"
        >
          <div className="sheet-heading">
            <div className="sheet-header">
              <Dialog.Title className="text-xl font-semibold">
                {title}
              </Dialog.Title>
              <Dialog.Close className="icon-button" aria-label="إغلاق">
                <X size={20} aria-hidden />
              </Dialog.Close>
            </div>
            <Dialog.Description className="text-muted">
              {description}
            </Dialog.Description>
          </div>
          <div className="sheet-body">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
