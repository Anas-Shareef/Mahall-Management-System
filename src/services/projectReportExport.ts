import ExcelJS from 'exceljs';
import type { ProjectReport } from './projectReport';
import {
  formatMoneyPlain,
  reportPeriodLabel,
  slugifyAscii,
} from './projectReport';

const MONEY_FMT = '"₹"#,##0.00';

const fileNameBase = (report: ProjectReport) =>
  `Project-Report_${slugifyAscii(report.projectName, `project-${report.projectId}`)}_${
    report.to || report.generatedAt.slice(0, 10)
  }`;

const escapeHtml = (value: unknown): string =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const statusLabel = (status: string) => status.charAt(0).toUpperCase() + status.slice(1);

const autoWidth = (worksheet: ExcelJS.Worksheet, widths: number[]) => {
  widths.forEach((width, index) => {
    worksheet.getColumn(index + 1).width = width;
  });
};

const styleHeader = (row: ExcelJS.Row) => {
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF00966B' } };
  row.alignment = { vertical: 'middle', wrapText: true };
  row.height = 22;
};

export const exportProjectReportExcel = async (report: ProjectReport): Promise<void> => {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'VM One – Mahall Management Portal';
  workbook.created = new Date();

  // ── Summary ──────────────────────────────────────────────────────────────
  const summary = workbook.addWorksheet('Summary');
  summary.columns = [{ width: 34 }, { width: 28 }, { width: 22 }];
  summary.mergeCells('A1:C1');
  summary.getCell('A1').value = 'Project Income & Expense Statement';
  summary.getCell('A1').font = { bold: true, size: 16, color: { argb: 'FF0F172A' } };
  summary.getCell('A2').value = report.projectName;
  summary.getCell('A2').font = { bold: true, size: 12, color: { argb: 'FF00966B' } };
  summary.addRow([]);
  summary.addRow(['Project', report.projectName]);
  summary.addRow(['Period', reportPeriodLabel(report)]);
  summary.addRow(['Pending expenses included', report.includePending ? 'Yes' : 'No']);
  summary.addRow(['Generated on', new Date(report.generatedAt).toLocaleString('en-IN')]);
  summary.addRow([]);
  summary.addRow(['Metric', 'Value']);
  const summaryHeaderRow = summary.lastRow!;
  styleHeader(summaryHeaderRow);

  const totalIncomeRow = summary.rowCount + 1;
  summary.addRow(['Total Income', null]);
  const totalExpenseRow = summary.rowCount + 1;
  summary.addRow(['Total Expense', null]);
  const balanceRow = summary.rowCount + 1;
  summary.addRow(['Balance (Income − Expense)', null]);
  const openingRow = summary.rowCount + 1;
  summary.addRow(['Opening Balance', report.openingBalance]);
  const closingRow = summary.rowCount + 1;
  summary.addRow(['Closing Balance', null]);
  summary.addRow([]);
  summary.addRow(['Income transactions', report.counts.donations]);
  summary.addRow(['Expense transactions', report.counts.expenses]);
  summary.addRow(['Linked campaigns', report.counts.campaigns]);
  summary.addRow(['Unassigned expenses (period)', report.unassignedExpenseTotal]);

  [totalIncomeRow, totalExpenseRow, balanceRow, openingRow, closingRow].forEach((r) => {
    summary.getCell(`B${r}`).numFmt = MONEY_FMT;
    summary.getCell(`A${r}`).font = { bold: true };
    summary.getCell(`B${r}`).font = { bold: true };
  });

  // ── Income ───────────────────────────────────────────────────────────────
  const income = workbook.addWorksheet('Income');
  income.columns = [
    { header: 'Date', width: 13 },
    { header: 'Campaign', width: 32 },
    { header: 'Donor', width: 28 },
    { header: 'Receipt / Ref', width: 20 },
    { header: 'Method', width: 16 },
    { header: 'Amount', width: 18 },
  ];
  styleHeader(income.getRow(1));
  income.views = [{ state: 'frozen', ySplit: 1 }];
  const subtotalRows: number[] = [];
  report.incomeGroups.forEach((group) => {
    group.lines.forEach((line) => {
      income.addRow([line.date, group.name, line.donor, line.receipt, line.method, line.amount]);
    });
    const subtotalRow = income.addRow(['', `${group.name} – Subtotal`, '', '', '', null]);
    subtotalRow.font = { bold: true };
    subtotalRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
    const lineCount = group.lines.length;
    const endRow = income.rowCount - 1;
    const startRow = endRow - lineCount + 1;
    subtotalRow.getCell(6).value = lineCount
      ? { formula: lineCount === 1 ? `F${startRow}` : `SUM(F${startRow}:F${endRow})` }
      : 0;
    subtotalRows.push(income.rowCount);
    income.addRow([]);
  });
  const incomeGrandRow = income.addRow(['', 'GRAND TOTAL INCOME', '', '', '', null]);
  incomeGrandRow.font = { bold: true, size: 12 };
  incomeGrandRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD1FAE5' } };
  incomeGrandRow.getCell(6).value = subtotalRows.length
    ? { formula: `SUM(${subtotalRows.map((r) => `F${r}`).join(',')})` }
    : 0;
  income.eachRow((row, rowNumber) => {
    if (rowNumber > 1) row.getCell(6).numFmt = MONEY_FMT;
  });

  // ── Expenses ─────────────────────────────────────────────────────────────
  const expenses = workbook.addWorksheet('Expenses');
  expenses.columns = [
    { header: 'Date', width: 13 },
    { header: 'Expense No', width: 15 },
    { header: 'Category', width: 24 },
    { header: 'Fund', width: 20 },
    { header: 'Paid To', width: 26 },
    { header: 'Description', width: 44 },
    { header: 'Method', width: 15 },
    { header: 'Status', width: 12 },
    { header: 'Amount', width: 18 },
  ];
  styleHeader(expenses.getRow(1));
  expenses.views = [{ state: 'frozen', ySplit: 1 }];
  const expenseSubtotalRows: number[] = [];
  report.expenseGroups.forEach((group) => {
    group.lines.forEach((line) => {
      expenses.addRow([
        line.date,
        line.expenseNumber,
        group.name,
        line.fund,
        line.paidTo,
        line.description,
        line.method,
        statusLabel(line.status),
        line.amount,
      ]);
    });
    const subtotalRow = expenses.addRow(['', '', `${group.name} – Subtotal`, '', '', '', '', '', null]);
    subtotalRow.font = { bold: true };
    subtotalRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF2F2' } };
    const lineCount = group.lines.length;
    const endRow = expenses.rowCount - 1;
    const startRow = endRow - lineCount + 1;
    subtotalRow.getCell(9).value = lineCount
      ? { formula: lineCount === 1 ? `I${startRow}` : `SUM(I${startRow}:I${endRow})` }
      : 0;
    expenseSubtotalRows.push(expenses.rowCount);
    expenses.addRow([]);
  });
  const expenseGrandRow = expenses.addRow(['', '', 'GRAND TOTAL EXPENSE', '', '', '', '', '', null]);
  expenseGrandRow.font = { bold: true, size: 12 };
  expenseGrandRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
  expenseGrandRow.getCell(9).value = expenseSubtotalRows.length
    ? { formula: `SUM(${expenseSubtotalRows.map((r) => `I${r}`).join(',')})` }
    : 0;
  expenses.eachRow((row, rowNumber) => {
    if (rowNumber > 1) row.getCell(9).numFmt = MONEY_FMT;
    if (rowNumber > 1) row.getCell(6).alignment = { wrapText: true, vertical: 'top' };
  });
  autoWidth(expenses, [13, 15, 24, 20, 26, 44, 15, 12, 18]);

  // ── Campaign vs Expense ──────────────────────────────────────────────────
  const comparison = workbook.addWorksheet('Campaign vs Expense');
  comparison.columns = [
    { header: 'Campaign', width: 36 },
    { header: 'Income', width: 18 },
    { header: 'Linked Expense', width: 18 },
    { header: 'Net', width: 18 },
  ];
  styleHeader(comparison.getRow(1));
  comparison.views = [{ state: 'frozen', ySplit: 1 }];
  report.campaignComparison.forEach((row, index) => {
    const excelRow = comparison.addRow([row.campaignName, row.income, row.linkedExpense, null]);
    excelRow.getCell(4).value = { formula: `B${index + 2}-C${index + 2}` };
  });
  const comparisonTotalRow = comparison.addRow(['TOTAL', null, null, null]);
  comparisonTotalRow.font = { bold: true };
  const lastComparisonDataRow = comparison.rowCount - 1;
  if (report.campaignComparison.length) {
    comparisonTotalRow.getCell(2).value = { formula: `SUM(B2:B${lastComparisonDataRow})` };
    comparisonTotalRow.getCell(3).value = { formula: `SUM(C2:C${lastComparisonDataRow})` };
    comparisonTotalRow.getCell(4).value = { formula: `SUM(D2:D${lastComparisonDataRow})` };
  } else {
    comparisonTotalRow.getCell(2).value = 0;
    comparisonTotalRow.getCell(3).value = 0;
    comparisonTotalRow.getCell(4).value = 0;
  }
  comparison.eachRow((row, rowNumber) => {
    if (rowNumber > 1) [2, 3, 4].forEach((c) => (row.getCell(c).numFmt = MONEY_FMT));
  });

  // Link summary cells to the detail sheet grand-total formulas.
  const incomeGrandAddress = incomeGrandRow.getCell(6).address;
  const expenseGrandAddress = expenseGrandRow.getCell(9).address;
  summary.getCell(`B${totalIncomeRow}`).value = { formula: `Income!${incomeGrandAddress}` };
  summary.getCell(`B${totalExpenseRow}`).value = { formula: `Expenses!${expenseGrandAddress}` };
  summary.getCell(`B${balanceRow}`).value = { formula: `B${totalIncomeRow}-B${totalExpenseRow}` };
  summary.getCell(`B${closingRow}`).value = { formula: `B${openingRow}+B${balanceRow}` };

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  downloadBlob(blob, `${fileNameBase(report)}.xlsx`);
};

const downloadBlob = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
};

export type ReportBranding = {
  organizationName?: string;
  organizationNameMalayalam?: string;
  logoUrl?: string | null;
  address?: string;
  adminDisplayName?: string;
};

const csvEscape = (value: string) => `"${value.replace(/"/g, '""')}"`;

export const buildProjectReportCsv = (report: ProjectReport): string => {
  const rows: string[][] = [];
  rows.push(['Project Income & Expense Statement', report.projectName]);
  rows.push(['Period', reportPeriodLabel(report)]);
  rows.push([]);
  rows.push(['Date', 'Type', 'Campaign / Category', 'Reference', 'Paid To / Donor', 'Method', 'Status', 'Amount']);
  report.incomeGroups.forEach((group) => {
    group.lines.forEach((line) => {
      rows.push([line.date, 'Income', group.name, line.receipt, line.donor, line.method, 'Received', formatMoneyPlain(line.amount)]);
    });
  });
  report.expenseGroups.forEach((group) => {
    group.lines.forEach((line) => {
      rows.push([line.date, 'Expense', group.name, line.expenseNumber, line.paidTo, line.method, statusLabel(line.status), formatMoneyPlain(line.amount)]);
    });
  });
  rows.push([]);
  rows.push(['Total Income', formatMoneyPlain(report.totalIncome)]);
  rows.push(['Total Expense', formatMoneyPlain(report.totalExpense)]);
  rows.push(['Balance', formatMoneyPlain(report.balance)]);
  return rows.map((r) => r.map((cell) => csvEscape(String(cell ?? ''))).join(',')).join('\r\n');
};

export const downloadProjectReportCsv = (report: ProjectReport) => {
  const csv = '\ufeff' + buildProjectReportCsv(report);
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `${fileNameBase(report)}.csv`);
};

/**
 * Print-optimised HTML export (browser Save as PDF). Uses a locally bundled
 * Noto Sans Malayalam font so conjuncts/chillus shape correctly.
 */
export const openProjectReportPdf = (
  report: ProjectReport,
  branding: ReportBranding = {}
): boolean => {
  const printWindow = window.open('', '_blank');
  if (!printWindow) return false;

  const orgName = branding.organizationName || 'VM ONE';
  const orgNameMl = branding.organizationNameMalayalam || '';
  const adminName = branding.adminDisplayName || 'Administrator';
  const period = reportPeriodLabel(report);
  const generated = new Date(report.generatedAt).toLocaleString('en-IN');
  const base = window.location.origin;
  const logo = branding.logoUrl
    ? `<img src="${escapeHtml(branding.logoUrl)}" alt="" style="height:46px;max-width:120px;object-fit:contain" />`
    : '';

  const incomeRows = report.incomeGroups
    .map((group) => {
      const lines = group.lines
        .map(
          (line) => `<tr>
            <td>${escapeHtml(line.date)}</td>
            <td>${escapeHtml(line.donor)}</td>
            <td>${escapeHtml(line.receipt)}</td>
            <td>${escapeHtml(line.method)}</td>
            <td class="num">${formatMoneyPlain(line.amount)}</td>
          </tr>`
        )
        .join('');
      return `<tr class="group"><td colspan="4">${escapeHtml(group.name)}</td><td class="num">${formatMoneyPlain(group.total)}</td></tr>${lines}`;
    })
    .join('');

  const expenseRows = report.expenseGroups
    .map((group) => {
      const lines = group.lines
        .map(
          (line) => `<tr>
            <td>${escapeHtml(line.date)}</td>
            <td>${escapeHtml(line.expenseNumber)}</td>
            <td>${escapeHtml(line.paidTo)}</td>
            <td>${escapeHtml(line.description)}</td>
            <td>${escapeHtml(line.method)}</td>
            <td>${escapeHtml(statusLabel(line.status))}</td>
            <td class="num">${formatMoneyPlain(line.amount)}</td>
          </tr>`
        )
        .join('');
      return `<tr class="group"><td colspan="6">${escapeHtml(group.name)}</td><td class="num">${formatMoneyPlain(group.total)}</td></tr>${lines}`;
    })
    .join('');

  const comparisonRows = report.campaignComparison
    .map(
      (row) => `<tr>
        <td>${escapeHtml(row.campaignName)}</td>
        <td class="num">${formatMoneyPlain(row.income)}</td>
        <td class="num">${formatMoneyPlain(row.linkedExpense)}</td>
        <td class="num">${formatMoneyPlain(row.net)}</td>
      </tr>`
    )
    .join('');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Project Income &amp; Expense Statement – ${escapeHtml(report.projectName)}</title>
<style>
  @font-face {
    font-family: 'NotoSansMalayalam';
    src: url('${base}/fonts/NotoSansMalayalam-Regular.woff2') format('woff2');
    font-weight: 400;
    font-style: normal;
    font-display: swap;
  }
  @font-face {
    font-family: 'NotoSansMalayalam';
    src: url('${base}/fonts/NotoSansMalayalam-SemiBold.woff2') format('woff2');
    font-weight: 600;
    font-style: normal;
    font-display: swap;
  }
  * { box-sizing: border-box; }
  body {
    font-family: 'Inter', 'Segoe UI', Arial, 'NotoSansMalayalam', sans-serif;
    margin: 0;
    padding: 26px 30px 40px;
    color: #0f172a;
    background: #fff;
    font-size: 11.5px;
  }
  h1, h2, h3, p { margin: 0; }
  .doc-header { display: flex; align-items: center; justify-content: space-between; gap: 20px; border-bottom: 2px solid #00966b; padding-bottom: 14px; }
  .org-name { font-size: 20px; font-weight: 800; letter-spacing: 0.02em; }
  .org-ml { font-family: 'NotoSansMalayalam', sans-serif; font-size: 12px; color: #047857; margin-top: 3px; }
  .org-meta { font-size: 10.5px; color: #64748b; margin-top: 4px; }
  .doc-title { text-align: right; }
  .doc-title h1 { font-size: 15px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.04em; }
  .doc-title p { font-size: 10.5px; color: #64748b; margin-top: 4px; }
  .meta-row { display: flex; flex-wrap: wrap; gap: 22px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 14px; margin: 14px 0 18px; font-size: 10.5px; color: #475569; }
  .meta-row strong { color: #0f172a; }
  .summary { display: flex; gap: 10px; margin-bottom: 18px; }
  .card { flex: 1; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 12px; }
  .card .label { font-size: 9px; font-weight: 800; color: #64748b; text-transform: uppercase; letter-spacing: 0.06em; }
  .card .value { font-size: 16px; font-weight: 800; margin-top: 4px; }
  .green { color: #047857; } .red { color: #b91c1c; } .primary { color: #00966b; }
  h2 { font-size: 12px; text-transform: uppercase; letter-spacing: 0.06em; margin: 18px 0 8px; color: #0f172a; border-left: 3px solid #00966b; padding-left: 8px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
  thead { display: table-header-group; }
  th { background: #f1f5f9; color: #475569; font-size: 9.5px; text-transform: uppercase; letter-spacing: 0.04em; text-align: left; padding: 6px 7px; border-bottom: 1.5px solid #cbd5e1; }
  td { padding: 5.5px 7px; border-bottom: 1px solid #eef2f7; vertical-align: top; }
  td.num, th.num { text-align: right; white-space: nowrap; }
  tr.group td { background: #f8fafc; font-weight: 700; }
  tr.total td { background: #ecfdf5; font-weight: 800; color: #065f46; border-top: 1.5px solid #a7f3d0; }
  tr.total.expense td { background: #fef2f2; color: #991b1b; border-top-color: #fecaca; }
  .note { font-size: 10px; color: #64748b; margin-top: 6px; }
  .footer { margin-top: 22px; border-top: 1px solid #e2e8f0; padding-top: 8px; display: flex; justify-content: space-between; color: #64748b; font-size: 9.5px; }
  .signatures { display: flex; justify-content: space-between; margin-top: 36px; }
  .sig { width: 180px; text-align: center; font-size: 10px; color: #64748b; }
  .sig .line { border-top: 1px solid #94a3b8; margin-bottom: 5px; padding-top: 2px; }
  @page { size: A4 portrait; margin: 12mm 10mm 14mm; }
  @media print {
    body { padding: 0; }
    .no-print { display: none !important; }
  }
</style>
</head>
<body>
  <div class="doc-header">
    <div>
      ${logo}
      <div class="org-name">${escapeHtml(orgName)}</div>
      ${orgNameMl ? `<div class="org-ml">${escapeHtml(orgNameMl)}</div>` : ''}
      <div class="org-meta">${escapeHtml(branding.address || '')}</div>
    </div>
    <div class="doc-title">
      <h1>Project Income &amp; Expense Statement</h1>
      <p>${escapeHtml(report.projectName)}</p>
      <p>${escapeHtml(period)}</p>
    </div>
  </div>

  <div class="meta-row">
    <span>Generated on: <strong>${escapeHtml(generated)}</strong></span>
    <span>Generated by: <strong>${escapeHtml(adminName)}</strong></span>
    <span>Pending expenses: <strong>${report.includePending ? 'Included' : 'Excluded'}</strong></span>
    <span>Voided expenses: <strong>Always excluded</strong></span>
  </div>

  <div class="summary">
    <div class="card"><div class="label">Total Income</div><div class="value green">₹${formatMoneyPlain(report.totalIncome)}</div></div>
    <div class="card"><div class="label">Total Expense</div><div class="value red">₹${formatMoneyPlain(report.totalExpense)}</div></div>
    <div class="card"><div class="label">Balance</div><div class="value ${report.balance < 0 ? 'red' : 'primary'}">₹${formatMoneyPlain(report.balance)}</div></div>
    <div class="card"><div class="label">Opening Balance</div><div class="value">₹${formatMoneyPlain(report.openingBalance)}</div></div>
    <div class="card"><div class="label">Closing Balance</div><div class="value">₹${formatMoneyPlain(report.closingBalance)}</div></div>
  </div>

  <h2>Income Detail</h2>
  ${report.incomeGroups.length ? `<table>
    <thead><tr><th>Date</th><th>Donor</th><th>Receipt / Ref</th><th>Method</th><th class="num">Amount (₹)</th></tr></thead>
    <tbody>${incomeRows}
      <tr class="total"><td colspan="4">Grand Total Income</td><td class="num">${formatMoneyPlain(report.totalIncome)}</td></tr>
    </tbody>
  </table>` : `<p class="note">No income transactions in this period.</p>`}

  <h2>Expense Detail</h2>
  ${report.expenseGroups.length ? `<table>
    <thead><tr><th>Date</th><th>Expense No</th><th>Paid To</th><th>Description</th><th>Method</th><th>Status</th><th class="num">Amount (₹)</th></tr></thead>
    <tbody>${expenseRows}
      <tr class="total expense"><td colspan="6">Grand Total Expense</td><td class="num">${formatMoneyPlain(report.totalExpense)}</td></tr>
    </tbody>
  </table>` : `<p class="note">No expense transactions in this period.</p>`}

  <h2>Campaign-wise Comparison</h2>
  ${report.campaignComparison.length ? `<table>
    <thead><tr><th>Campaign</th><th class="num">Income (₹)</th><th class="num">Linked Expense (₹)</th><th class="num">Net (₹)</th></tr></thead>
    <tbody>${comparisonRows}</tbody>
  </table>` : `<p class="note">No campaigns linked to this project.</p>`}

  ${report.unassignedExpenseCount ? `<p class="note">${report.unassignedExpenseCount} approved expense(s) totalling ₹${formatMoneyPlain(report.unassignedExpenseTotal)} are not linked to any project and are therefore excluded from this statement.</p>` : ''}

  <div class="signatures">
    <div class="sig"><div class="line"></div>Treasurer</div>
    <div class="sig"><div class="line"></div>Secretary</div>
    <div class="sig"><div class="line"></div>President</div>
  </div>

  <div class="footer">
    <span>Generated by VM One – Mahall Management Portal</span>
    <span>${escapeHtml(generated)} • ${escapeHtml(adminName)}</span>
  </div>

  <script>
    window.onload = function () { setTimeout(function () { window.print(); }, 250); };
  </script>
</body>
</html>`;

  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.close();
  return true;
};
