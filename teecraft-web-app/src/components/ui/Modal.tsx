import { useEffect, type ReactNode } from "react";

type ModalProps = {
  open: boolean;
  children: ReactNode;
  onClose: () => void;
  contentClassName?: string;
};

export function Modal({ open, children, onClose, contentClassName = "review-dialog" }: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="review-overlay" onClick={onClose}>
      <div
        className={contentClassName}
        role="dialog"
        aria-modal="true"
        onClick={(event) => event.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}
