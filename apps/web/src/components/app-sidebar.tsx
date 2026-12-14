"use client";

import {
  BarChart3Icon,
  BoxesIcon,
  BriefcaseBusinessIcon,
  Building2Icon,
  CheckIcon,
  ChevronsUpDownIcon,
  ChevronUpIcon,
  ClipboardListIcon,
  CpuIcon,
  FactoryIcon,
  FileCode2Icon,
  FileSpreadsheetIcon,
  FileTextIcon,
  LandmarkIcon,
  LayersIcon,
  LayoutDashboardIcon,
  LogOutIcon,
  MapIcon,
  PackageIcon,
  PenLineIcon,
  ReceiptIcon,
  ReceiptTextIcon,
  ShieldCheckIcon,
  ShoppingCartIcon,
  SlidersHorizontalIcon,
  TruckIcon,
  UserCircle2Icon,
  UserCogIcon,
  UsersIcon,
  WalletIcon,
  WrenchIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { logoutAction } from "@/actions/auth";
import { stopActAsCompanyAction, switchCompanyAction } from "@/actions/companies";
import { FacilaLogo, FacilaSymbol } from "@/components/brand/facila-logo";
import { companyRoleLabels } from "@/schemas/company-members";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarSeparator,
  useSidebar,
} from "@/components/ui/sidebar";

import type { AppShellContext, AppShellUser } from "./app-shell";

const companyNavigationGroups = [
  {
    label: "Visão Geral",
    items: [
      {
        href: "/dashboard",
        label: "Dashboard",
        icon: LayoutDashboardIcon,
      },
    ],
  },
  {
    label: "Comercial",
    items: [
      {
        href: "/crm",
        label: "CRM",
        icon: BriefcaseBusinessIcon,
      },
      {
        href: "/crm/proposals",
        label: "Propostas / Orçamentos",
        icon: FileSpreadsheetIcon,
      },
      {
        href: "/clients",
        label: "Clientes",
        icon: UsersIcon,
      },
      {
        href: "/maps",
        label: "Mapa de Clientes",
        icon: MapIcon,
      },
      {
        href: "/contracts",
        label: "Contratos",
        icon: FileTextIcon,
      },
      {
        href: "/contracts/documents",
        label: "Assinaturas Digitais",
        icon: PenLineIcon,
      },
      {
        href: "/sales",
        label: "Pedidos de Venda",
        icon: ShoppingCartIcon,
      },
      {
        href: "/billing",
        label: "Faturamento",
        icon: LayersIcon,
      },
    ],
  },
  {
    label: "Catálogo & Operação",
    items: [
      {
        href: "/service-orders",
        label: "Ordens de Serviço",
        icon: ClipboardListIcon,
      },
      {
        href: "/products",
        label: "Produtos",
        icon: PackageIcon,
      },
      {
        href: "/services",
        label: "Serviços",
        icon: WrenchIcon,
      },
      {
        href: "/inventory",
        label: "Estoque",
        icon: BoxesIcon,
      },
      {
        href: "/assets",
        label: "Ativos & Comodato",
        icon: CpuIcon,
      },
    ],
  },
  {
    label: "Financeiro",
    items: [
      {
        href: "/accounts-receivable",
        label: "Contas a receber",
        icon: ReceiptIcon,
      },
      {
        href: "/accounts-payable",
        label: "Contas a pagar",
        icon: WalletIcon,
      },
      {
        href: "/banking",
        label: "Tesouraria & Bancos",
        icon: LandmarkIcon,
      },
      {
        href: "/reports",
        label: "Relatórios & DRE",
        icon: BarChart3Icon,
      },
      {
        href: "/suppliers",
        label: "Fornecedores",
        icon: TruckIcon,
      },
    ],
  },
  {
    label: "Fiscal",
    items: [
      {
        href: "/service-invoices",
        label: "Notas de Serviço (NFS-e)",
        icon: ReceiptTextIcon,
      },
      {
        href: "/product-invoices",
        label: "Notas de Produto (NF-e)",
        icon: FileCode2Icon,
      },
      {
        href: "/issuers",
        label: "Emissores",
        icon: FactoryIcon,
      },
    ],
  },
  {
    label: "Configurações",
    items: [
      {
        href: "/finance/settings",
        label: "Financeiro & Empresa",
        icon: SlidersHorizontalIcon,
      },
      {
        href: "/users",
        label: "Usuários",
        icon: UserCogIcon,
      },
    ],
  },
] as const;

const salesNavigationGroups = [
  {
    label: "Comercial",
    items: [
      {
        href: "/crm",
        label: "CRM",
        icon: BriefcaseBusinessIcon,
      },
      {
        href: "/crm/proposals",
        label: "Propostas / Orçamentos",
        icon: FileSpreadsheetIcon,
      },
      {
        href: "/clients",
        label: "Clientes",
        icon: UsersIcon,
      },
      {
        href: "/maps",
        label: "Mapa de Clientes",
        icon: MapIcon,
      },
    ],
  },
] as const;

const technicianNavigationGroups = [
  {
    label: "Operação em Campo",
    items: [
      {
        href: "/field",
        label: "Meu Dia",
        icon: WrenchIcon,
      },
      {
        href: "/inventory",
        label: "Minha Viatura",
        icon: BoxesIcon,
      },
    ],
  },
] as const;

const platformNavigationGroups = [
  {
    label: "Plataforma",
    items: [
      {
        href: "/platform/companies",
        label: "Empresas",
        icon: Building2Icon,
      },
    ],
  },
] as const;

const navigation = {
  company: [
    ...companyNavigationGroups.flatMap((group) => [...group.items]),
    ...salesNavigationGroups.flatMap((group) => [...group.items]),
    ...technicianNavigationGroups.flatMap((group) => [...group.items]),
  ],
  platform: platformNavigationGroups.flatMap((group) => [...group.items]),
};

export function getNavigationItem(area: AppShellContext["kind"], pathname: string) {
  let best: (typeof navigation)[typeof area][number] | undefined;
  for (const item of navigation[area]) {
    if (pathname === item.href || pathname.startsWith(`${item.href}/`)) {
      if (!best || item.href.length > best.href.length) {
        best = item;
      }
    }
  }
  return best;
}

function getInitials(name: string) {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

  return initials || "U";
}

type AppSidebarProps = React.ComponentProps<typeof Sidebar> & {
  context: AppShellContext;
  user: AppShellUser;
};

export function AppSidebar({ context, user, ...props }: AppSidebarProps) {
  const pathname = usePathname();
  const { isMobile, setOpenMobile } = useSidebar();
  const groups =
    context.kind === "platform"
      ? platformNavigationGroups
      : context.role === "technician"
        ? technicianNavigationGroups
        : context.role === "sales"
          ? salesNavigationGroups
          : companyNavigationGroups;
  const homeHref = groups[0].items[0].href;
  const isActingAs = context.kind === "company" && context.isActingAs;

  let activeHref: string | null = null;
  for (const group of groups) {
    for (const item of group.items) {
      if (pathname === item.href || pathname.startsWith(`${item.href}/`)) {
        if (!activeHref || item.href.length > activeHref.length) {
          activeHref = item.href;
        }
      }
    }
  }

  function closeMobileNavigation() {
    if (isMobile) {
      setOpenMobile(false);
    }
  }

  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarHeader className="h-14 justify-center border-b border-sidebar-border px-2 py-0">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              size="lg"
              tooltip="Facila"
              className="h-9 hover:bg-transparent active:bg-transparent [&_svg]:size-auto [&_svg]:h-7 [&_svg]:w-auto group-data-[collapsible=icon]:size-8! group-data-[collapsible=icon]:p-0!"
            >
              <Link href={homeHref} onClick={closeMobileNavigation}>
                <span className="hidden size-8 shrink-0 items-center justify-center group-data-[collapsible=icon]:flex">
                  <FacilaSymbol className="h-7 w-auto" />
                </span>
                <span className="min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
                  <FacilaLogo className="h-7 w-auto" />
                </span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <nav aria-label="Navegação principal">
          {groups.map((group) => (
            <SidebarGroup key={group.label} className="py-1.5">
              <SidebarGroupLabel className="px-3 text-[11px] font-semibold uppercase tracking-wider text-sidebar-foreground/50">
                {group.label}
              </SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu className="gap-0.5">
                  {group.items.map((item) => {
                    const isActive = item.href === activeHref;

                    return (
                      <SidebarMenuItem key={item.href}>
                        <SidebarMenuButton
                          asChild
                          isActive={isActive}
                          tooltip={item.label}
                          className="h-9 gap-3 px-3 text-[13px] data-active:bg-sidebar-accent data-active:text-sidebar-primary data-active:shadow-[inset_3px_0_0_var(--sidebar-primary)] group-data-[collapsible=icon]:size-8! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0! group-data-[collapsible=icon]:data-active:shadow-none"
                        >
                          <Link
                            href={item.href}
                            aria-current={isActive ? "page" : undefined}
                            onClick={closeMobileNavigation}
                          >
                            <item.icon aria-hidden="true" />
                            <span className="group-data-[collapsible=icon]:sr-only">
                              {item.label}
                            </span>
                          </Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    );
                  })}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          ))}
        </nav>
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border px-2 py-2.5">
        {isActingAs ? (
          <>
            <div className="flex items-center gap-2 px-2 text-xs font-medium text-warning group-data-[collapsible=icon]:hidden">
              <span className="size-2 rounded-full bg-warning" aria-hidden="true" />
              Modo suporte ativo
            </div>
            <SidebarMenu>
              <SidebarMenuItem>
                <form action={stopActAsCompanyAction}>
                  <SidebarMenuButton
                    asChild
                    tooltip="Sair do modo suporte"
                    className="h-10 text-warning hover:bg-warning-soft hover:text-warning group-data-[collapsible=icon]:size-8! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0!"
                  >
                    <button type="submit">
                      <ShieldCheckIcon aria-hidden="true" />
                      <span className="group-data-[collapsible=icon]:sr-only">
                        Sair do modo suporte
                      </span>
                    </button>
                  </SidebarMenuButton>
                </form>
              </SidebarMenuItem>
            </SidebarMenu>
            <SidebarSeparator className="my-0" />
          </>
        ) : null}

        <SidebarMenu className="mb-1">
          <SidebarMenuItem>
            {context.kind === "company" &&
            !context.isActingAs &&
            (context.availableCompanies?.length ?? 0) > 1 ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <SidebarMenuButton
                    tooltip={context.label}
                    className="h-9 gap-2 px-2 text-xs font-medium text-sidebar-foreground/80 data-open:bg-sidebar-accent group-data-[collapsible=icon]:size-8! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0!"
                  >
                    <Building2Icon className="size-4 shrink-0" aria-hidden="true" />
                    <span className="truncate group-data-[collapsible=icon]:sr-only">
                      {context.label}
                    </span>
                    <ChevronsUpDownIcon
                      className="ml-auto size-3.5 text-sidebar-foreground/50 group-data-[collapsible=icon]:hidden"
                      aria-hidden="true"
                    />
                  </SidebarMenuButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  side={isMobile ? "top" : "right"}
                  align="end"
                  sideOffset={8}
                  className="min-w-60"
                >
                  <DropdownMenuLabel className="text-xs text-muted-foreground">
                    Alternar empresa ativa
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {context.availableCompanies!.map((opt) => {
                    const isCurrent = opt.companyId === context.companyId;
                    return (
                      <form
                        key={opt.companyId}
                        action={async () => {
                          await switchCompanyAction(opt.companyId);
                        }}
                      >
                        <DropdownMenuItem asChild>
                          <button
                            type="submit"
                            className="flex w-full items-center justify-between gap-2 px-2 py-2 text-left"
                          >
                            <span className="min-w-0">
                              <span className="block truncate text-sm font-medium">
                                {opt.companyName}
                              </span>
                              <span className="block text-[11px] text-muted-foreground">
                                {companyRoleLabels[opt.role]}
                              </span>
                            </span>
                            {isCurrent ? (
                              <CheckIcon className="size-4 shrink-0 text-primary" aria-hidden="true" />
                            ) : null}
                          </button>
                        </DropdownMenuItem>
                      </form>
                    );
                  })}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <SidebarMenuButton
                tooltip={context.label}
                className="h-9 gap-2 px-2 text-xs font-medium text-sidebar-foreground/70 hover:bg-transparent active:bg-transparent group-data-[collapsible=icon]:size-8! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0!"
              >
                <Building2Icon className="size-4 shrink-0" aria-hidden="true" />
                <span className="truncate group-data-[collapsible=icon]:sr-only">
                  {context.label}
                </span>
              </SidebarMenuButton>
            )}
          </SidebarMenuItem>
        </SidebarMenu>

        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton
                  size="lg"
                  aria-label={`Abrir menu de ${user.name}`}
                  className="h-12 gap-3 px-2 data-open:bg-sidebar-accent group-data-[collapsible=icon]:size-8! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0!"
                >
                  <Avatar className="size-8 rounded-md" size="default">
                    {user.image ? <AvatarImage src={user.image} alt="" /> : null}
                    <AvatarFallback className="rounded-md bg-navy text-xs font-semibold text-primary-foreground">
                      {getInitials(user.name)}
                    </AvatarFallback>
                  </Avatar>
                  <span className="min-w-0 flex-1 text-left group-data-[collapsible=icon]:hidden">
                    <span className="block truncate text-sm font-medium">{user.name}</span>
                    <span className="block truncate text-xs text-sidebar-foreground/55">
                      {user.email}
                    </span>
                  </span>
                  <ChevronUpIcon
                    className="ml-auto size-4 text-sidebar-foreground/50 group-data-[collapsible=icon]:hidden"
                    aria-hidden="true"
                  />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                side={isMobile ? "top" : "right"}
                align="end"
                sideOffset={8}
                className="min-w-60"
              >
                <DropdownMenuLabel className="px-2 py-1.5 font-normal">
                  <span className="block truncate text-sm font-medium text-foreground">
                    {user.name}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {user.email}
                  </span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link href="/account" onClick={closeMobileNavigation} className="w-full px-2 py-2">
                    <UserCircle2Icon aria-hidden="true" />
                    Minha conta
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <form action={logoutAction}>
                  <DropdownMenuItem asChild>
                    <button type="submit" className="w-full px-2 py-2">
                      <LogOutIcon aria-hidden="true" />
                      Sair
                    </button>
                  </DropdownMenuItem>
                </form>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail title="Recolher ou expandir menu" />
    </Sidebar>
  );
}
