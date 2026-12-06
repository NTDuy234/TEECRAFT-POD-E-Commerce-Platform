import type { ReactNode } from "react";

type ModalProps = {
  open: boolean;
  children: ReactNode;
  onClose: () => void;
  contentClassName?: string;
};

export function Modal({ open, children, onClose, contentClassName = "review-dialog" }: ModalProps) {
  if (!open) return null;

  return (
    <div className="review-overlay" onClick={onClose}>
      <div className={contentClassName} onClick={(event) => event.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}
