import { CheckCircle2, FileText, Landmark, Mail, ReceiptText } from "lucide-react";

type BillingPipelineStepsProps = {
  activeStep: 1 | 2 | 3 | 4;
};

const STEPS = [
  {
    step: 1 as const,
    title: "1. Gerar títulos",
    subtitle: "Contratos elegíveis do ciclo",
    icon: ReceiptText,
    phaseLabel: null,
  },
  {
    step: 2 as const,
    title: "2. Emitir NFS-e",
    subtitle: "SEFIN Nacional item a item",
    icon: FileText,
    phaseLabel: null,
  },
  {
    step: 3 as const,
    title: "3. Boletos Inter + Pix",
    subtitle: "Registro e PDF automático",
    icon: Landmark,
    phaseLabel: null,
  },
  {
    step: 4 as const,
    title: "4. Enviar cobranças",
    subtitle: "E-mail Zoho + 2ª via",
    icon: Mail,
    phaseLabel: null,
  },
];

export function BillingPipelineSteps({ activeStep }: BillingPipelineStepsProps) {
  return (
    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
      {STEPS.map((item) => {
        const Icon = item.icon;
        const isDone = item.step < activeStep;
        const isActive = item.step === activeStep;
        const isUpcoming = Boolean(item.phaseLabel);

        return (
          <div
            key={item.step}
            className={`flex items-start gap-3 rounded-lg border p-3 ${
              isActive
                ? "border-primary/40 bg-primary/[0.04]"
                : isDone
                  ? "border-success/30 bg-success-soft/40"
                  : "bg-card"
            }`}
          >
            <div
              className={`mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md ${
                isActive
                  ? "bg-primary text-primary-foreground"
                  : isDone
                    ? "bg-success-soft text-success"
                    : "bg-muted text-muted-foreground"
              }`}
            >
              {isDone ? <CheckCircle2 className="size-4" /> : <Icon className="size-4" />}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p
                  className={`truncate text-sm font-medium ${
                    isActive ? "text-primary" : "text-foreground"
                  }`}
                >
                  {item.title}
                </p>
                {isUpcoming ? (
                  <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                    {item.phaseLabel}
                  </span>
                ) : null}
              </div>
              <p className="text-xs text-muted-foreground">{item.subtitle}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
