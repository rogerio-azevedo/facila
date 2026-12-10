import Link from "next/link";
import { notFound } from "next/navigation";

import { AccountPayableActions } from "@/components/accounts-payable/account-payable-actions";
import { AccountPayableForm } from "@/components/accounts-payable/account-payable-form";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCompetenceMonth } from "@/lib/billing";
import { formatCurrency, formatDate, toDateInputValue } from "@/lib/format-currency";
import { accountPayableStatusLabels } from "@/schemas/accounts-payable";
import { paymentMethodLabels } from "@/schemas/accounts-receivable";
import {
  getAccountPayableById,
  listAccountsPayableByRecurrenceGroup,
  type AccountPayablePaymentMethod,
  type AccountPayableStatus,
} from "@/server/dal/accounts-payable";
import { listBankAccountOptions } from "@/server/dal/bank-accounts";
import { listCostCenterOptions } from "@/server/dal/cost-centers";
import { listFinancialCategoryOptions } from "@/server/dal/financial-categories";
import { listSupplierOptions } from "@/server/dal/suppliers";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

type AccountPayableDetailPageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function AccountPayableDetailPage({
  params,
  searchParams,
}: AccountPayableDetailPageProps) {
  await requireCompanyPagePermission("accounts-payable:read");
  const { id } = await params;
  const query = await searchParams;
  const uploadError =
    typeof query.uploadError === "string" ? query.uploadError : undefined;

  const payable = await getAccountPayableById(id);

  if (!payable) {
    notFound();
  }

  const [suppliers, bankAccounts, expenseCategories, costCenters, groupItems] =
    await Promise.all([
      listSupplierOptions(),
      listBankAccountOptions(),
      listFinancialCategoryOptions("expense"),
      listCostCenterOptions(),
      payable.recurrenceGroupId
        ? listAccountsPayableByRecurrenceGroup(payable.recurrenceGroupId)
        : Promise.resolve([]),
    ]);

  const status = payable.status as AccountPayableStatus;
  const paymentMethod = payable.paymentMethod as AccountPayablePaymentMethod | null;
  const isEditable = status === "pending";
  const supplierName = suppliers.find((s) => s.id === payable.supplierId)?.name;
  const bankName = bankAccounts.find((b) => b.id === payable.bankAccountId)?.name;
  const category = expenseCategories.find((c) => c.id === payable.categoryId);

  return (
    <div className="space-y-4">
      <PageHeader
        title={payable.description}
        description={`Vencimento ${formatDate(payable.dueDate)} · ${formatCurrency(payable.amount)} · ${accountPayableStatusLabels[status]}${payable.installmentNumber && payable.installmentTotal ? ` · Parcela ${payable.installmentNumber}/${payable.installmentTotal}` : ""}`}
        actions={
          <Button variant="outline" asChild>
            <Link href="/accounts-payable">Voltar</Link>
          </Button>
        }
      />

      <div className="grid gap-3 rounded-lg border bg-card p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <p className="text-xs text-muted-foreground">Fornecedor</p>
          <p className="font-medium">{supplierName ?? "Sem fornecedor"}</p>
        </div>

        <div>
          <p className="text-xs text-muted-foreground">Categoria DRE</p>
          <p className="font-medium">
            {category
              ? category.code
                ? `${category.code} · ${category.name}`
                : category.name
              : "Sem categoria"}
          </p>
        </div>

        <div>
          <p className="text-xs text-muted-foreground">Pago / Acréscimos</p>
          <p className="font-medium tabular-nums">
            {payable.paidAmount ? formatCurrency(payable.paidAmount) : "R$ 0,00"}
            {Number(payable.interestAmount) > 0 || Number(payable.fineAmount) > 0
              ? ` (+${formatCurrency(Number(payable.interestAmount) + Number(payable.fineAmount))} juros/multa)`
              : ""}
          </p>
        </div>

        <div>
          <p className="text-xs text-muted-foreground">Pagamento / Conta</p>
          <p className="font-medium">
            {paymentMethod
              ? `${paymentMethodLabels[paymentMethod]}${payable.paymentDate ? ` em ${formatDate(payable.paymentDate)}` : ""}`
              : "Aguardando pagamento"}
            {bankName ? ` · ${bankName}` : ""}
          </p>
        </div>
      </div>

      <AccountPayableForm
        key={`${payable.id}-${payable.updatedAt.toISOString()}`}
        mode="edit"
        accountPayableId={payable.id}
        suppliers={suppliers}
        bankAccounts={bankAccounts}
        expenseCategories={expenseCategories}
        costCenters={costCenters}
        readOnly={!isEditable}
        initial={{
          supplierId: payable.supplierId ?? "",
          bankAccountId: payable.bankAccountId ?? "",
          categoryId: payable.categoryId ?? "",
          costCenterId: payable.costCenterId ?? "",
          description: payable.description,
          amount: payable.amount,
          competenceMonth: formatCompetenceMonth(payable.competenceDate),
          issueDate: toDateInputValue(payable.issueDate),
          dueDate: toDateInputValue(payable.dueDate),
          paymentMethod: paymentMethod ?? "",
          barcode: payable.barcode ?? "",
          documentNumber: payable.documentNumber ?? "",
          notes: payable.notes ?? "",
        }}
        attachmentMeta={{
          filename: payable.attachmentFilename,
          mime: payable.attachmentMime,
          size: payable.attachmentSize,
          uploadedAt: payable.attachmentUploadedAt,
        }}
        initialUploadError={uploadError}
      />

      <AccountPayableActions
        key={`${payable.id}-${status}-${payable.paidAmount ?? "0"}`}
        accountPayableId={payable.id}
        status={status}
        amount={payable.amount}
        paidAmount={payable.paidAmount}
        interestAmount={payable.interestAmount}
        fineAmount={payable.fineAmount}
        discountAmount={payable.discountAmount}
        defaultBankAccountId={payable.bankAccountId}
        defaultPaymentMethod={paymentMethod}
        bankAccounts={bankAccounts}
      />

      {groupItems.length > 1 ? (
        <Card>
          <CardHeader>
            <CardTitle>Série de parcelas / recorrência ({groupItems.length})</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="h-8 py-1.5 text-xs uppercase">Parcela</TableHead>
                    <TableHead className="h-8 py-1.5 text-xs uppercase">Vencimento</TableHead>
                    <TableHead className="h-8 py-1.5 text-xs uppercase">Valor</TableHead>
                    <TableHead className="h-8 py-1.5 text-xs uppercase">Status</TableHead>
                    <TableHead className="h-8 py-1.5 text-right text-xs uppercase">
                      Ação
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {groupItems.map((item) => (
                    <TableRow
                      key={item.id}
                      className={item.id === payable.id ? "bg-primary/[0.04]" : undefined}
                    >
                      <TableCell className="py-1.5 text-sm font-medium">
                        {item.installmentNumber}/{item.installmentTotal}
                        {item.id === payable.id ? (
                          <span className="ml-1.5 text-xs text-primary">(atual)</span>
                        ) : null}
                      </TableCell>
                      <TableCell className="py-1.5 text-sm">
                        {formatDate(item.dueDate)}
                      </TableCell>
                      <TableCell className="py-1.5 text-sm tabular-nums">
                        {formatCurrency(item.amount)}
                      </TableCell>
                      <TableCell className="py-1.5 text-sm">
                        {accountPayableStatusLabels[item.status]}
                      </TableCell>
                      <TableCell className="py-1.5 text-right">
                        {item.id !== payable.id ? (
                          <Button asChild size="sm" variant="outline">
                            <Link href={`/accounts-payable/${item.id}`}>Abrir</Link>
                          </Button>
                        ) : (
                          "-"
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
