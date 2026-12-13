import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Download,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  X,
  XCircle,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import {
  EXPENSE_CATEGORIES,
  type Transaction,
  type TransactionCategory,
  type TransactionStatus,
  type UserProfile,
  formatINR,
  rupeesToPaise,
  suggestCategory,
} from '../shared/types.ts';

interface PaymentsViewProps {
  profile: UserProfile;
  transactions: Transaction[];
  initialSubTab?: 'pay' | 'qr' | 'history';
  selectedReceipt: Transaction | null;
  onSelectReceipt: (tx: Transaction | null) => void;
  onExecutePayment: (input: {
    recipientName: string;
    recipientUpi: string;
    amountPaise: number;
    category: TransactionCategory;
    note: string;
    idempotencyKey: string;
    sandboxOutcome: TransactionStatus;
  }) => Promise<{ transaction: Transaction; deduplicated: boolean }>;
}

const SAMPLE_MERCHANT_QRS = [
  {
    name: 'Swiggy Instamart',
    upi: 'swiggy@icici',
    amount: '450',
    note: 'Grocery order',
  },
  {
    name: 'Third Wave Coffee',
    upi: 'thirdwave@ybl',
    amount: '280',
    note: 'Coffee & snack',
  },
  {
    name: 'Namma Metro',
    upi: 'bmrcl@sbi',
    amount: '200',
    note: 'Metro card recharge',
  },
];

function createIdempotencyKey(): string {
  return `idem_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export const PaymentsView: React.FC<PaymentsViewProps> = ({
  profile,
  transactions,
  initialSubTab = 'pay',
  selectedReceipt,
  onSelectReceipt,
  onExecutePayment,
}) => {
  const [subTab, setSubTab] = useState<'pay' | 'qr' | 'history'>(initialSubTab);

  // Payment form state
  const [recipientUpi, setRecipientUpi] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [amountRupees, setAmountRupees] = useState('');
  const [category, setCategory] = useState<TransactionCategory>('Food');
  const [note, setNote] = useState('');
  const [sandboxOutcome, setSandboxOutcome] = useState<TransactionStatus>('Successful');
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => createIdempotencyKey());
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [lastPaymentNotice, setLastPaymentNotice] = useState<string | null>(null);

  // QR Scanner state
  const [qrInput, setQrInput] = useState('');
  const [qrError, setQrError] = useState<string | null>(null);

  // History filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const handleParseQrUri = (rawUri: string) => {
    setQrError(null);
    const trimmed = rawUri.trim();
    if (!trimmed.startsWith('upi://pay')) {
      setQrError('Invalid UPI QR payload. Expected a URI starting with upi://pay?');
      return;
    }
    try {
      const queryStr = trimmed.split('?')[1] ?? '';
      const params = new URLSearchParams(queryStr);
      const pa = params.get('pa') ?? '';
      const pn = params.get('pn') ?? 'UPI Merchant';
      const am = params.get('am') ?? '';
      const tn = params.get('tn') ?? '';
      if (!pa || !pa.includes('@')) {
        setQrError('QR code is missing a valid recipient UPI ID (pa).');
        return;
      }
      setRecipientUpi(pa);
      setRecipientName(pn);
      if (am) setAmountRupees(am);
      if (tn) setNote(tn);
      setCategory(suggestCategory(`${pn} ${tn}`));
      setIdempotencyKey(createIdempotencyKey());
      setSubTab('pay');
    } catch {
      setQrError('Could not parse UPI QR code payload.');
    }
  };

  const handleOpenConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setLastPaymentNotice(null);

    if (!/^[a-zA-Z0-9._-]+@[a-zA-Z0-9]+$/.test(recipientUpi.trim())) {
      setFormError('Enter a valid UPI ID (e.g. merchant@okaxis).');
      return;
    }
    if (!recipientName.trim()) {
      setFormError('Enter recipient name.');
      return;
    }
    const paise = rupeesToPaise(amountRupees);
    if (!paise || paise < 100 || paise > 10_000_000) {
      setFormError('Amount must be between ₹1 and ₹1,00,000.');
      return;
    }
    if (sandboxOutcome === 'Successful' && paise > profile.demoWalletBalancePaise) {
      setFormError('Amount exceeds your available Demo Wallet Balance.');
      return;
    }
    setConfirmOpen(true);
  };

  const handleConfirmPayment = async (reuseIdempotency = false) => {
    setFormError(null);
    const paise = rupeesToPaise(amountRupees);
    if (!paise) return;

    const keyToUse = reuseIdempotency ? idempotencyKey : idempotencyKey;
    setSubmitting(true);
    try {
      const res = await onExecutePayment({
        recipientName: recipientName.trim(),
        recipientUpi: recipientUpi.trim(),
        amountPaise: paise,
        category,
        note: note.trim(),
        idempotencyKey: keyToUse,
        sandboxOutcome,
      });
      setConfirmOpen(false);
      onSelectReceipt(res.transaction);
      setLastPaymentNotice(
        res.deduplicated
          ? `Idempotency check blocked duplicate debit (returned existing reference ${res.transaction.referenceId}).`
          : `Simulated UPI payment finalized via server webhook with status: ${res.transaction.status}.`
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Payment simulation failed.');
      setConfirmOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadReceipt = (tx: Transaction) => {
    const lines = [
      'UPI SMARTPAY – SIMULATED SANDBOX RECEIPT',
      '========================================',
      'Notice: Simulated UPI Sandbox Payment (No real money transferred)',
      `Reference ID: ${tx.referenceId}`,
      `Idempotency Key: ${tx.idempotencyKey}`,
      `Status: ${tx.status}`,
      `Direction: ${tx.direction.toUpperCase()}`,
      `Amount: ${formatINR(tx.amountPaise)}`,
      `Counterparty: ${tx.counterpartyName}`,
      `Counterparty UPI: ${tx.counterpartyUpi}`,
      `Category: ${tx.category}`,
      `Date: ${tx.txDate}`,
      `Note: ${tx.note || 'N/A'}`,
      '========================================',
    ].join('\n');

    const blob = new Blob([lines], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `smartpay-receipt-${tx.referenceId}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const filteredTransactions = useMemo(() => {
    return transactions.filter((tx) => {
      if (categoryFilter !== 'All' && tx.category !== categoryFilter) return false;
      if (statusFilter !== 'All' && tx.status !== statusFilter) return false;
      if (fromDate && tx.txDate < fromDate) return false;
      if (toDate && tx.txDate > toDate) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          tx.counterpartyName.toLowerCase().includes(q) ||
          tx.counterpartyUpi.toLowerCase().includes(q) ||
          tx.referenceId.toLowerCase().includes(q) ||
          (tx.note ?? '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [transactions, categoryFilter, statusFilter, fromDate, toDate, searchQuery]);

  const monthlySummary = useMemo(() => {
    let debit = 0;
    let credit = 0;
    for (const tx of filteredTransactions) {
      if (tx.status === 'Successful') {
        if (tx.direction === 'debit') debit += tx.amountPaise;
        else credit += tx.amountPaise;
      }
    }
    return { debit, credit };
  }, [filteredTransactions]);

  const userQrValue = `upi://pay?pa=${encodeURIComponent(profile.upiHandle)}&pn=${encodeURIComponent(profile.displayName)}&cu=INR`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">Payments & Ledger</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Simulated UPI sandbox payments with server webhook verification and receipts
          </p>
        </div>

        <div className="inline-flex p-1 bg-slate-100 rounded-xl self-start">
          {(
            [
              { id: 'pay', label: 'Send UPI' },
              { id: 'qr', label: 'QR Scan & My QR' },
              { id: 'history', label: 'Transactions' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubTab(item.id)}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                subTab === item.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {lastPaymentNotice && (
        <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-900 flex items-center justify-between gap-3">
          <span>{lastPaymentNotice}</span>
          <button type="button" onClick={() => setLastPaymentNotice(null)} className="text-indigo-700 font-medium">
            Dismiss
          </button>
        </div>
      )}

      {/* SUBTAB 1: SEND VIA UPI ID */}
      {subTab === 'pay' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-6">
            <div className="flex items-center justify-between gap-4 mb-5">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Send Simulated UPI Payment</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Demo Wallet Available:{' '}
                  <span className="font-mono font-medium text-slate-800">
                    {formatINR(profile.demoWalletBalancePaise)}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubTab('qr')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>Scan QR</span>
              </button>
            </div>

            {formError && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                {formError}
              </div>
            )}

            <form onSubmit={handleOpenConfirm} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Recipient UPI ID</label>
                  <input
                    type="text"
                    required
                    value={recipientUpi}
                    onChange={(e) => setRecipientUpi(e.target.value)}
                    placeholder="swiggy@icici"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Recipient Name</label>
                  <input
                    type="text"
                    required
                    value={recipientName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRecipientName(val);
                      setCategory(suggestCategory(`${val} ${note}`));
                    }}
                    placeholder="Swiggy Instamart"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Amount (INR ₹)</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    value={amountRupees}
                    onChange={(e) => setAmountRupees(e.target.value)}
                    placeholder="450.00"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Category (Auto-suggested)</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as TransactionCategory)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Payment Note</label>
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => {
                      setNote(e.target.value);
                      if (recipientName || e.target.value) {
                        setCategory(suggestCategory(`${recipientName} ${e.target.value}`));
                      }
                    }}
                    placeholder="Lunch order or bill share"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Sandbox Outcome Simulation</label>
                  <select
                    value={sandboxOutcome}
                    onChange={(e) => setSandboxOutcome(e.target.value as TransactionStatus)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  >
                    <option value="Successful">Successful (Webhook Confirmed)</option>
                    <option value="Pending">Pending (Awaiting Gateway)</option>
                    <option value="Failed">Failed (Gateway Timeout)</option>
                    <option value="Reversed">Reversed (Auto Refund)</option>
                  </select>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
                <div>
                  <span className="text-slate-500">Idempotency Key:</span>{' '}
                  <span className="font-mono text-slate-800">{idempotencyKey}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setIdempotencyKey(createIdempotencyKey())}
                  className="inline-flex items-center gap-1 text-indigo-700 font-medium hover:underline self-start sm:self-auto"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>New Key</span>
                </button>
              </div>

              <button
                type="submit"
                className="w-full h-11 rounded-xl bg-[#0B1533] text-white text-sm font-medium hover:bg-[#13224d] transition-colors flex items-center justify-center gap-2"
              >
                <Send className="w-4 h-4" />
                <span>Review Simulated Payment</span>
              </button>
            </form>
          </div>

          {/* Sandbox Safeguard Info */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
              <ShieldAlert className="w-4 h-4 text-indigo-700" />
              <span>Payment Sandbox Safeguards</span>
            </div>
            <ul className="space-y-3 text-xs text-slate-600 leading-relaxed">
              <li>
                <strong className="text-slate-900">Simulated Sandbox Only:</strong> No real NPCI, bank account, or INR money movement takes place.
              </li>
              <li>
                <strong className="text-slate-900">Zero UPI PIN Collection:</strong> SmartPay never asks for, transmits, or stores UPI PINs or bank passwords.
              </li>
              <li>
                <strong className="text-slate-900">Webhook Verification:</strong> Every payment starts as Pending and finalizes only after HMAC-SHA256 webhook confirmation.
              </li>
              <li>
                <strong className="text-slate-900">Idempotency Protection:</strong> Re-submitting with the same idempotency key returns the original transaction without double-debiting.
              </li>
            </ul>
          </div>
        </div>
      )}

      {/* SUBTAB 2: QR SCANNER & MY QR */}
      {subTab === 'qr' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Scan or Decode Merchant UPI QR</h2>
            <p className="text-xs text-slate-500">
              Tap a sample merchant QR below or paste any standard <span className="font-mono">upi://pay?</span> QR payload to auto-fill payment details.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {SAMPLE_MERCHANT_QRS.map((m) => {
                const uri = `upi://pay?pa=${m.upi}&pn=${encodeURIComponent(m.name)}&am=${m.amount}&cu=INR&tn=${encodeURIComponent(m.note)}`;
                return (
                  <button
                    key={m.upi}
                    type="button"
                    onClick={() => handleParseQrUri(uri)}
                    className="p-3 rounded-xl border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/40 transition-colors text-left flex flex-col items-center gap-2"
                  >
                    <QRCodeSVG value={uri} size={84} level="M" />
                    <div className="text-center">
                      <div className="text-xs font-medium text-slate-900">{m.name}</div>
                      <div className="text-[11px] font-mono text-slate-500">₹{m.amount}</div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="pt-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Paste Scanned UPI QR URI</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={qrInput}
                  onChange={(e) => setQrInput(e.target.value)}
                  placeholder="upi://pay?pa=merchant@okaxis&pn=Cafe&am=150&cu=INR"
                  className="flex-1 h-10 px-3 rounded-xl border border-slate-200 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
                <button
                  type="button"
                  onClick={() => handleParseQrUri(qrInput)}
                  className="px-4 h-10 rounded-xl bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 whitespace-nowrap"
                >
                  Decode QR
                </button>
              </div>
              {qrError && <p className="text-xs text-red-600 mt-1.5">{qrError}</p>}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col items-center justify-center text-center">
            <h2 className="text-base font-semibold text-slate-900">Receive via My SmartPay QR</h2>
            <p className="text-xs text-slate-500 mt-1 mb-5">
              Share this simulated UPI QR code for testing split repayments
            </p>
            <div className="p-5 rounded-2xl border border-slate-200 bg-white">
              <QRCodeSVG value={userQrValue} size={172} level="M" />
            </div>
            <div className="mt-4 text-sm font-medium text-slate-900">{profile.displayName}</div>
            <div className="text-xs font-mono text-slate-500 mt-0.5">{profile.upiHandle}</div>
          </div>
        </div>
      )}

      {/* SUBTAB 3: TRANSACTION HISTORY & FILTERS */}
      {subTab === 'history' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="lg:col-span-2 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search merchant, UPI ID, or reference..."
                className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-10 px-3 rounded-xl border border-slate-200 text-sm bg-white"
            >
              <option value="All">All Categories</option>
              {[...EXPENSE_CATEGORIES, 'Income'].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-10 px-3 rounded-xl border border-slate-200 text-sm bg-white"
            >
              <option value="All">All Statuses</option>
              <option value="Successful">Successful</option>
              <option value="Pending">Pending</option>
              <option value="Failed">Failed</option>
              <option value="Reversed">Reversed</option>
            </select>

            <div className="flex gap-2">
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                aria-label="From date"
                className="w-full h-10 px-2 rounded-xl border border-slate-200 text-xs"
              />
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                aria-label="To date"
                className="w-full h-10 px-2 rounded-xl border border-slate-200 text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 py-3 px-4 rounded-xl bg-slate-50 border border-slate-200 text-xs">
            <span className="text-slate-600">
              Showing <strong className="text-slate-900">{filteredTransactions.length}</strong> records
            </span>
            <div className="flex items-center gap-6 font-mono tabular-nums">
              <span className="text-slate-700">
                Debits: <strong className="text-slate-900">{formatINR(monthlySummary.debit)}</strong>
              </span>
              <span className="text-emerald-700">
                Credits: <strong>{formatINR(monthlySummary.credit)}</strong>
              </span>
            </div>
          </div>

          {filteredTransactions.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
              No transactions match your current filters.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredTransactions.map((tx) => (
                <button
                  key={tx.id}
                  type="button"
                  onClick={() => onSelectReceipt(tx)}
                  className="w-full py-3.5 px-2 -mx-2 flex items-center justify-between gap-4 text-left hover:bg-slate-50 rounded-xl transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        tx.direction === 'credit' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {tx.direction === 'credit' ? (
                        <ArrowDownLeft className="w-4 h-4" />
                      ) : (
                        <ArrowUpRight className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate">{tx.counterpartyName}</div>
                      <div className="text-xs text-slate-500 truncate mt-0.5">
                        {tx.counterpartyUpi} · {tx.category} · {tx.txDate}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div
                      className={`text-sm font-mono tabular-nums font-medium ${
                        tx.direction === 'credit' ? 'text-emerald-700' : 'text-slate-900'
                      }`}
                    >
                      {tx.direction === 'credit' ? '+' : '-'}
                      {formatINR(tx.amountPaise)}
                    </div>
                    <div className="text-[11px] text-slate-500 flex items-center justify-end gap-1 mt-0.5">
                      {tx.status === 'Successful' && <CheckCircle2 className="w-3 h-3 text-emerald-600" />}
                      {tx.status === 'Pending' && <Clock className="w-3 h-3 text-amber-600" />}
                      {tx.status === 'Failed' && <XCircle className="w-3 h-3 text-red-600" />}
                      {tx.status === 'Reversed' && <RotateCcw className="w-3 h-3 text-indigo-600" />}
                      <span>{tx.status}</span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* PAYMENT CONFIRMATION MODAL */}
      {confirmOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-slate-900">Confirm Simulated Payment</h3>
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">To</span>
                <span className="font-medium text-slate-900">{recipientName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">UPI ID</span>
                <span className="font-mono text-slate-800">{recipientUpi}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Amount</span>
                <span className="font-mono font-semibold text-slate-900">
                  {formatINR(rupeesToPaise(amountRupees) ?? 0)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Sandbox Outcome</span>
                <span className="font-medium text-indigo-700">{sandboxOutcome}</span>
              </div>
            </div>

            <p className="text-xs text-slate-500 mt-4 leading-relaxed">
              This is a simulated payment request. Status will be verified by the backend webhook before updating your demo wallet balance. No UPI PIN is requested or stored.
            </p>

            <div className="mt-5 flex gap-3">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmOpen(false)}
                className="flex-1 h-11 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleConfirmPayment(false)}
                className="flex-1 h-11 rounded-xl bg-indigo-700 text-white text-sm font-medium hover:bg-indigo-800 disabled:opacity-60"
              >
                {submitting ? 'Verifying...' : 'Confirm & Pay'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TRANSACTION RECEIPT MODAL */}
      {selectedReceipt && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">Transaction Receipt</h3>
                <p className="text-xs text-slate-500">Simulated UPI Sandbox Record</p>
              </div>
              <button
                type="button"
                onClick={() => onSelectReceipt(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-center py-4 border-y border-slate-100">
              <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
                {selectedReceipt.direction === 'credit' ? '+' : '-'}
                {formatINR(selectedReceipt.amountPaise)}
              </div>
              <div className="text-xs font-medium text-slate-600 mt-1">
                {selectedReceipt.status} · {selectedReceipt.category}
              </div>
            </div>

            <div className="py-4 space-y-2.5 text-xs">
              <div className="flex justify-between gap-4">
                <span className="text-slate-500">Counterparty</span>
                <span className="font-medium text-slate-900 text-right">{selectedReceipt.counterpartyName}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-slate-500">UPI ID</span>
                <span className="font-mono text-slate-800 text-right">{selectedReceipt.counterpartyUpi}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-slate-500">Reference ID</span>
                <span className="font-mono text-slate-800 text-right">{selectedReceipt.referenceId}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-slate-500">Idempotency Key</span>
                <span className="font-mono text-slate-700 text-right">{selectedReceipt.idempotencyKey}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-slate-500">Date</span>
                <span className="font-mono text-slate-800 text-right">{selectedReceipt.txDate}</span>
              </div>
              {selectedReceipt.note && (
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500">Note</span>
                  <span className="text-slate-800 text-right">{selectedReceipt.note}</span>
                </div>
              )}
            </div>

            <div className="mt-2 flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() => handleDownloadReceipt(selectedReceipt)}
                className="flex-1 h-10 rounded-xl bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 inline-flex items-center justify-center gap-2"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Receipt</span>
              </button>
              {recipientUpi && selectedReceipt.idempotencyKey === idempotencyKey && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleConfirmPayment(true)}
                  className="flex-1 h-10 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Test Duplicate Key
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
