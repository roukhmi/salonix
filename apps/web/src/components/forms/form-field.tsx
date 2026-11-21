"use client";

import { CircleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

export interface ControlProps {
  id: string;
  "aria-describedby"?: string;
  "aria-invalid"?: true;
}

function describedBy(...ids: Array<string | undefined>) {
  const value = ids.filter(Boolean).join(" ");
  return value || undefined;
}

export function FieldError({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} className="flex items-start gap-1.5 text-sm leading-5 font-medium text-destructive">
      <CircleAlert aria-hidden="true" className="mt-px size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

interface FormFieldProps {
  id: string;
  label: ReactNode;
  hint?: ReactNode;
  error?: string;
  optional?: boolean;
  className?: string;
  children: (control: ControlProps) => ReactNode;
}

/**
 * Label + control + hint + error. The control receives its id and `aria-describedby` /
 * `aria-invalid`, so hints and errors are read with the field.
 */
export function FormField({ id, label, hint, error, optional, className, children }: FormFieldProps) {
  const t = useTranslations("common");
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={id}>
        {label}
        {optional ? (
          <span className="ms-1.5 font-normal text-muted-foreground">({t("optional")})</span>
        ) : null}
      </Label>
      {children({
        id,
        "aria-describedby": describedBy(hintId, errorId),
        "aria-invalid": error ? true : undefined,
      })}
      {hint ? (
        <p id={hintId} className="text-sm leading-5 text-muted-foreground">
          {hint}
        </p>
      ) : null}
      {error && errorId ? <FieldError id={errorId}>{error}</FieldError> : null}
    </div>
  );
}

interface FieldsetProps {
  id: string;
  legend: ReactNode;
  hint?: ReactNode;
  error?: string;
  className?: string;
  children: ReactNode;
}

/** A group of radios or checkboxes with a legend, hint and error. */
export function Fieldset({ id, legend, hint, error, className, children }: FieldsetProps) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  return (
    <fieldset
      id={id}
      aria-describedby={describedBy(hintId, errorId)}
      aria-invalid={error ? true : undefined}
      className={cn("space-y-2", className)}
    >
      <legend className="text-sm leading-6 font-semibold text-foreground">{legend}</legend>
      {hint ? (
        <p id={hintId} className="-mt-1 text-sm leading-5 text-muted-foreground">
          {hint}
        </p>
      ) : null}
      {children}
      {error && errorId ? <FieldError id={errorId}>{error}</FieldError> : null}
    </fieldset>
  );
}
