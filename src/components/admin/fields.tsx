import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

// Simple, accessible form fields for the admin area (server-renderable).

const control =
  "w-full rounded-xl border border-input bg-white px-3 py-2 text-sm text-foreground shadow-xs focus-visible:border-rose-deep focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-rose-deep/30";

export function Field({ label, htmlFor, hint, children, className }: { label: string; htmlFor: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={htmlFor} className="text-xs font-semibold tracking-wide text-cocoa uppercase">
        {label}
      </label>
      {children}
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function TextInput(props: React.ComponentProps<"input">) {
  return <input {...props} className={cn(control, "h-10", props.className)} />;
}

export function TextArea(props: React.ComponentProps<"textarea">) {
  return <textarea rows={4} {...props} className={cn(control, "min-h-24", props.className)} />;
}

export function SelectInput(props: React.ComponentProps<"select">) {
  return <select {...props} className={cn(control, "h-10", props.className)} />;
}

export function CheckboxGroup({
  legend,
  name,
  options,
  selected,
}: {
  legend: string;
  name: string;
  options: { value: string; label: string }[];
  selected: string[];
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-xs font-semibold tracking-wide text-cocoa uppercase">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <label
            key={option.value}
            className="flex cursor-pointer items-center gap-2 rounded-full border border-input bg-white px-3 py-1.5 text-sm has-[:checked]:border-cocoa has-[:checked]:bg-blush/60"
          >
            <input type="checkbox" name={name} value={option.value} defaultChecked={selected.includes(option.value)} className="accent-rose-deep" />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Section({ title, description, children, id }: { title: string; description?: string; children: ReactNode; id?: string }) {
  return (
    <section id={id} aria-labelledby={id ? `${id}-title` : undefined} className="rounded-3xl border border-border bg-white p-5 shadow-xs sm:p-7">
      <h2 id={id ? `${id}-title` : undefined} className="text-2xl text-cocoa">
        {title}
      </h2>
      {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
      <div className="mt-5">{children}</div>
    </section>
  );
}

export function TwoColumns({ children }: { children: ReactNode }) {
  return <div className="grid gap-4 md:grid-cols-2">{children}</div>;
}
