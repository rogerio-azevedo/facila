import {
  BriefcaseBusinessIcon,
  Building2Icon,
  CalculatorIcon,
  Code2Icon,
  GraduationCapIcon,
  HardHatIcon,
  HeartPulseIcon,
  MegaphoneIcon,
  ScaleIcon,
  WrenchIcon,
} from "lucide-react";

const SEGMENTS = [
  { icon: MegaphoneIcon, label: "Agências" },
  { icon: BriefcaseBusinessIcon, label: "Consultorias" },
  { icon: Code2Icon, label: "Software & TI" },
  { icon: CalculatorIcon, label: "Contabilidade" },
  { icon: ScaleIcon, label: "Advocacia" },
  { icon: HeartPulseIcon, label: "Clínicas" },
  { icon: HardHatIcon, label: "Engenharia" },
  { icon: WrenchIcon, label: "Manutenção" },
  { icon: Building2Icon, label: "Facilities" },
  { icon: GraduationCapIcon, label: "Escolas & cursos" },
] as const;

export function SegmentsMarquee() {
  return (
    <section aria-label="Segmentos atendidos" className="relative bg-ink pb-24 text-primary-foreground">
      <p className="mx-auto max-w-6xl px-6 text-center text-sm font-medium tracking-wide text-primary-foreground/45">
        Feito para quem vive de contrato recorrente
      </p>
      <div className="group relative mt-8 overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_12%,black_88%,transparent)]">
        <div className="flex w-max animate-marquee gap-4 group-hover:[animation-play-state:paused]">
          {[0, 1].map((copy) => (
            <ul key={copy} aria-hidden={copy === 1} className="flex shrink-0 gap-4">
              {SEGMENTS.map((segment) => (
                <li
                  key={segment.label}
                  className="flex items-center gap-3 rounded-full border border-primary-foreground/10 bg-primary-foreground/[0.03] px-6 py-3.5 text-lg font-medium whitespace-nowrap text-primary-foreground/70"
                >
                  <segment.icon className="size-5 text-glow" aria-hidden />
                  {segment.label}
                </li>
              ))}
            </ul>
          ))}
        </div>
      </div>
    </section>
  );
}
