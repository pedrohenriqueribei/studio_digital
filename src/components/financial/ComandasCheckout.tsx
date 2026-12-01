import React, { useState, useMemo } from 'react';
import {
  Receipt,
  DollarSign,
  CreditCard,
  QrCode,
  Banknote,
  CheckCircle2,
  Trash2,
  Printer,
  X,
  TrendingUp,
  XCircle,
  AlertCircle,
  CalendarX,
  RotateCcw,
  Search,
  Eye,
  Ban,
  Users,
  Plus,
  Split,
  Undo2,
  ShieldAlert,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Comanda, ComandaItem, PaymentMethodType } from '../../types';
import {
  getComandaProfessionalSplit,
  getComandaProfessionalsLabel,
  getComandaProfessionalIds,
  resolveItemCommissionPercentage,
} from '../../utils/commissions';
import {
  toCents,
  fromCents,
  clampCents,
  calcPercentCents,
} from '../../utils/money';

interface PaymentDraftRow {
  id: string;
  method: PaymentMethodType;
  amount: string;
  feePercent: string;
  reference: string;
}

const PAYMENT_OPTIONS: Array<{
  id: PaymentMethodType;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'pix', label: 'PIX Instantâneo', shortLabel: 'PIX', icon: QrCode },
  { id: 'cartao_credito', label: 'Crédito', shortLabel: 'Crédito', icon: CreditCard },
  { id: 'cartao_debito', label: 'Débito', shortLabel: 'Débito', icon: CreditCard },
  { id: 'dinheiro', label: 'Dinheiro', shortLabel: 'Dinheiro', icon: Banknote },
];

export const ComandasCheckout: React.FC = () => {
  const {
    activeComandas,
    createOrUpdateComanda,
    closeComanda,
    refundClosedComanda,
    cancelComanda,
    reopenComanda,
    activeServices,
    activeProfessionals,
    appointments,
    currentRole,
  } = useApp();

  const [filterStatus, setFilterStatus] = useState<
    'todas' | 'aberta' | 'fechada' | 'cancelada' | 'estornada'
  >('todas');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedComanda, setSelectedComanda] = useState<Comanda | null>(null);

  // Checkout state (single & split payment + discount + surcharge + card fee)
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodType>('pix');
  const [singleFeePercent, setSingleFeePercent] = useState<string>('0');
  const [isSplitPayment, setIsSplitPayment] = useState<boolean>(false);
  const [splitRows, setSplitRows] = useState<PaymentDraftRow[]>([]);
  const [discountAmount, setDiscountAmount] = useState<number>(0);
  const [surchargeAmount, setSurchargeAmount] = useState<number>(0);

  // Modals & action state
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelReasonInput, setCancelReasonInput] = useState('');
  const [refundModalOpen, setRefundModalOpen] = useState(false);
  const [refundReasonInput, setRefundReasonInput] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [receiptFeedback, setReceiptFeedback] = useState<string | null>(null);

  // New item addition inside modal
  const [newItemName, setNewItemName] = useState('');
  const [newItemPrice, setNewItemPrice] = useState<number>(50);
  const [newItemQuantity, setNewItemQuantity] = useState<number>(1);
  const [newItemType, setNewItemType] = useState<'servico' | 'produto'>('produto');
  const [newItemProId, setNewItemProId] = useState<string>('');
  const [newItemServiceId, setNewItemServiceId] = useState<string>('');

  const canManageRefund = currentRole !== 'profissional' && currentRole !== 'client';

  // Counts
  const openCount = useMemo(
    () => activeComandas.filter((c) => c.status === 'aberta').length,
    [activeComandas]
  );
  const closedCount = useMemo(
    () => activeComandas.filter((c) => c.status === 'fechada').length,
    [activeComandas]
  );
  const cancelledCount = useMemo(
    () => activeComandas.filter((c) => c.status === 'cancelada').length,
    [activeComandas]
  );
  const refundedCount = useMemo(
    () => activeComandas.filter((c) => c.status === 'estornada').length,
    [activeComandas]
  );

  const filteredComandas = useMemo(() => {
    return activeComandas.filter((c) => {
      if (filterStatus !== 'todas' && c.status !== filterStatus) return false;
      if (searchTerm.trim()) {
        const query = searchTerm.toLowerCase();
        const matchesClient = (c.clientName || '').toLowerCase().includes(query);
        const matchesPro = getComandaProfessionalsLabel(c, activeProfessionals)
          .toLowerCase()
          .includes(query);
        const matchesId = c.id.toLowerCase().includes(query);
        const matchesItems = (c.items || []).some((it) =>
          it.name.toLowerCase().includes(query)
        );
        if (!matchesClient && !matchesPro && !matchesId && !matchesItems) return false;
      }
      return true;
    });
  }, [activeComandas, activeProfessionals, filterStatus, searchTerm]);

  // Aggregate exact metrics in cents from closed comandas
  const financialMetrics = useMemo(() => {
    const closed = activeComandas.filter((c) => c.status === 'fechada');
    let totalRevenueCents = 0;
    let totalCommissionsCents = 0;
    let totalCardFeesCents = 0;
    let pendingCommissionsCents = 0;

    closed.forEach((c) => {
      totalRevenueCents += toCents(c.total || 0);
      totalCardFeesCents += toCents(c.cardFeeTotal || 0);
      const split = getComandaProfessionalSplit(c, activeServices, activeProfessionals);
      totalCommissionsCents += toCents(split.totalCommissions);
      split.itemsBreakdown.forEach((bd) => {
        if (bd.professionalId !== '__studio__' && bd.item.payoutStatus !== 'pago') {
          pendingCommissionsCents += toCents(bd.commissionAmount);
        }
      });
    });

    const count = closed.length;
    const avgTicket = count > 0 ? fromCents(Math.round(totalRevenueCents / count)) : 0;
    const studioNetCents = Math.max(
      0,
      totalRevenueCents - totalCommissionsCents - totalCardFeesCents
    );

    const cancelledValue = fromCents(
      activeComandas
        .filter((c) => c.status === 'cancelada' || c.status === 'estornada')
        .reduce((acc, c) => acc + toCents(c.total || 0), 0)
    );

    return {
      totalRevenue: fromCents(totalRevenueCents),
      avgTicket,
      totalCommissions: fromCents(totalCommissionsCents),
      pendingCommissions: fromCents(pendingCommissionsCents),
      totalCardFees: fromCents(totalCardFeesCents),
      studioNet: fromCents(studioNetCents),
      count,
      cancelledValue,
    };
  }, [activeComandas, activeServices, activeProfessionals]);

  // Computed live totals for selected comanda
  const liveTotals = useMemo(() => {
    if (!selectedComanda) {
      return { subtotal: 0, discount: 0, surcharge: 0, total: 0, cardFee: 0 };
    }
    const subtotalCents = (selectedComanda.items || []).reduce(
      (acc, it) => acc + toCents(it.price) * Math.max(1, it.quantity || 1),
      0
    );
    const isOpen = selectedComanda.status === 'aberta';
    const rawDisc = isOpen ? discountAmount : selectedComanda.discount || 0;
    const rawSur = isOpen ? surchargeAmount : selectedComanda.surcharge || 0;
    const discountCents = clampCents(toCents(rawDisc), 0, subtotalCents);
    const surchargeCents = Math.max(0, toCents(rawSur));
    const totalCents = subtotalCents - discountCents + surchargeCents;

    let cardFeeCents = toCents(selectedComanda.cardFeeTotal || 0);
    if (isOpen) {
      if (isSplitPayment) {
        cardFeeCents = splitRows.reduce((acc, row) => {
          const amtCents = toCents(parseFloat(row.amount.replace(',', '.')) || 0);
          const pct = Math.max(0, Math.min(30, parseFloat(row.feePercent.replace(',', '.')) || 0));
          return acc + calcPercentCents(amtCents, pct);
        }, 0);
      } else {
        const pct = Math.max(
          0,
          Math.min(30, parseFloat(singleFeePercent.replace(',', '.')) || 0)
        );
        cardFeeCents = calcPercentCents(totalCents, pct);
      }
    }

    return {
      subtotal: fromCents(subtotalCents),
      discount: fromCents(discountCents),
      surcharge: fromCents(surchargeCents),
      total: fromCents(totalCents),
      cardFee: fromCents(cardFeeCents),
    };
  }, [selectedComanda, discountAmount, surchargeAmount, isSplitPayment, splitRows, singleFeePercent]);

  // Breakdown em tempo real da comanda selecionada no modal
  const selectedComandaSplit = useMemo(() => {
    if (!selectedComanda) return null;
    const syncedComanda: Comanda = {
      ...selectedComanda,
      subtotal: liveTotals.subtotal,
      discount: liveTotals.discount,
      surcharge: liveTotals.surcharge,
      total: liveTotals.total,
      cardFeeTotal:
        selectedComanda.status === 'aberta'
          ? liveTotals.cardFee
          : selectedComanda.cardFeeTotal || 0,
    };
    return getComandaProfessionalSplit(syncedComanda, activeServices, activeProfessionals);
  }, [selectedComanda, liveTotals, activeServices, activeProfessionals]);

  const splitSumCents = useMemo(() => {
    return splitRows.reduce(
      (acc, r) => acc + Math.max(0, toCents(parseFloat(r.amount.replace(',', '.')) || 0)),
      0
    );
  }, [splitRows]);

  const splitDiffCents = toCents(liveTotals.total) - splitSumCents;

  const handleOpenComanda = (c: Comanda) => {
    const subtotalCents = (c.items || []).reduce(
      (acc, it) => acc + toCents(it.price) * Math.max(1, it.quantity || 1),
      0
    );
    const clampedDisc = fromCents(clampCents(toCents(c.discount || 0), 0, subtotalCents));
    const sur = fromCents(Math.max(0, toCents(c.surcharge || 0)));
    const total = fromCents(subtotalCents - toCents(clampedDisc) + toCents(sur));

    setSelectedComanda(c);
    setDiscountAmount(clampedDisc);
    setSurchargeAmount(sur);
    setPaymentMethod(c.paymentMethod || 'pix');
    setSingleFeePercent('0');
    setIsSplitPayment(false);
    setSplitRows([
      {
        id: 'row_1',
        method: 'pix',
        amount: total.toFixed(2),
        feePercent: '0',
        reference: '',
      },
    ]);
    setNewItemProId(c.professionalId || activeProfessionals[0]?.id || '');
    setNewItemServiceId('');
    setNewItemQuantity(1);
    setActionError(null);
    setReceiptFeedback(null);
  };

  const handleToggleSplitMode = (enableSplit: boolean) => {
    setIsSplitPayment(enableSplit);
    setActionError(null);
    if (enableSplit) {
      const halfCents = Math.floor(toCents(liveTotals.total) / 2);
      const restCents = toCents(liveTotals.total) - halfCents;
      setSplitRows([
        {
          id: `row_${Date.now()}_1`,
          method: paymentMethod,
          amount: fromCents(halfCents).toFixed(2),
          feePercent: singleFeePercent || '0',
          reference: '',
        },
        {
          id: `row_${Date.now()}_2`,
          method: paymentMethod === 'pix' ? 'cartao_credito' : 'pix',
          amount: fromCents(restCents).toFixed(2),
          feePercent: '0',
          reference: '',
        },
      ]);
    }
  };

  const handleAddItemToComanda = (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !selectedComanda ||
      selectedComanda.status !== 'aberta' ||
      !newItemName.trim() ||
      newItemPrice <= 0
    ) {
      return;
    }

    const qty = Math.max(1, Math.min(99, Math.round(newItemQuantity || 1)));
    const unitPriceCents = toCents(newItemPrice);
    const assignedPro = newItemProId
      ? activeProfessionals.find((p) => p.id === newItemProId)
      : undefined;

    const baseItem: ComandaItem = {
      id: `item_${Date.now()}`,
      name: newItemName.trim(),
      type: newItemType,
      price: fromCents(unitPriceCents),
      quantity: qty,
      ...(newItemServiceId ? { serviceId: newItemServiceId } : {}),
      ...(assignedPro
        ? {
            professionalId: assignedPro.id,
            professionalName: assignedPro.name,
          }
        : {}),
    };

    const commPct = assignedPro
      ? resolveItemCommissionPercentage(
          baseItem,
          activeServices,
          activeProfessionals,
          assignedPro.id
        )
      : 0;

    const newItem: ComandaItem = {
      ...baseItem,
      commissionPercentage: commPct,
      commissionValue: fromCents(calcPercentCents(unitPriceCents * qty, commPct)),
    };

    const updatedItems = [...selectedComanda.items, newItem];
    const newSubtotalCents = updatedItems.reduce(
      (acc, it) => acc + toCents(it.price) * Math.max(1, it.quantity || 1),
      0
    );
    const clampedDiscCents = clampCents(toCents(discountAmount), 0, newSubtotalCents);
    const surCents = Math.max(0, toCents(surchargeAmount));

    const draftComanda: Comanda = {
      ...selectedComanda,
      items: updatedItems,
      subtotal: fromCents(newSubtotalCents),
      discount: fromCents(clampedDiscCents),
      ...(surCents > 0 ? { surcharge: fromCents(surCents) } : {}),
      total: fromCents(newSubtotalCents - clampedDiscCents + surCents),
    };
    const nextProIds = getComandaProfessionalIds(draftComanda);
    const updatedComanda: Comanda = {
      ...draftComanda,
      professionalIds: nextProIds,
      professionalId: nextProIds[0] || selectedComanda.professionalId,
      professionalName: getComandaProfessionalsLabel(draftComanda, activeProfessionals),
    };

    setDiscountAmount(fromCents(clampedDiscCents));
    setSelectedComanda(updatedComanda);
    createOrUpdateComanda(updatedComanda);

    setNewItemName('');
    setNewItemPrice(50);
    setNewItemQuantity(1);
    setNewItemServiceId('');
  };

  const handleRemoveItem = (itemId: string) => {
    if (!selectedComanda || selectedComanda.status !== 'aberta') return;
    if (selectedComanda.items.length <= 1) {
      setActionError('A comanda precisa ter ao menos 1 item. Para zerar, cancele a comanda.');
      return;
    }

    const updatedItems = selectedComanda.items.filter((i) => i.id !== itemId);
    const newSubtotalCents = updatedItems.reduce(
      (acc, it) => acc + toCents(it.price) * Math.max(1, it.quantity || 1),
      0
    );
    const clampedDiscCents = clampCents(toCents(discountAmount), 0, newSubtotalCents);
    const surCents = Math.max(0, toCents(surchargeAmount));

    const draftComanda: Comanda = {
      ...selectedComanda,
      items: updatedItems,
      subtotal: fromCents(newSubtotalCents),
      discount: fromCents(clampedDiscCents),
      ...(surCents > 0 ? { surcharge: fromCents(surCents) } : {}),
      total: fromCents(newSubtotalCents - clampedDiscCents + surCents),
    };
    const nextProIds = getComandaProfessionalIds(draftComanda);
    const updatedComanda: Comanda = {
      ...draftComanda,
      professionalIds: nextProIds,
      professionalId: nextProIds[0] || selectedComanda.professionalId,
      professionalName: getComandaProfessionalsLabel(draftComanda, activeProfessionals),
    };

    setActionError(null);
    setDiscountAmount(fromCents(clampedDiscCents));
    setSelectedComanda(updatedComanda);
    createOrUpdateComanda(updatedComanda);
  };

  const handleFinalizePayment = async () => {
    if (!selectedComanda || selectedComanda.status !== 'aberta' || isSubmitting) return;
    setActionError(null);

    let paymentPayload:
      | PaymentMethodType
      | Array<{
          method: PaymentMethodType;
          amount: number;
          feePercent?: number;
          reference?: string;
        }>;

    if (isSplitPayment) {
      if (splitDiffCents !== 0) {
        setActionError(
          `A soma das parcelas precisa fechar exatamente R$ ${liveTotals.total.toFixed(2)}. Diferença atual: R$ ${fromCents(Math.abs(splitDiffCents)).toFixed(2)}.`
        );
        return;
      }
      paymentPayload = splitRows.map((r) => ({
        method: r.method,
        amount: fromCents(toCents(parseFloat(r.amount.replace(',', '.')) || 0)),
        feePercent: Math.max(0, Math.min(30, parseFloat(r.feePercent.replace(',', '.')) || 0)),
        reference: r.reference.trim() || undefined,
      }));
    } else {
      const feePct = Math.max(
        0,
        Math.min(30, parseFloat(singleFeePercent.replace(',', '.')) || 0)
      );
      if (feePct > 0) {
        paymentPayload = [
          {
            method: paymentMethod,
            amount: liveTotals.total,
            feePercent: feePct,
          },
        ];
      } else {
        paymentPayload = paymentMethod;
      }
    }

    setIsSubmitting(true);
    try {
      const result = await closeComanda(
        selectedComanda.id,
        paymentPayload,
        liveTotals.discount,
        liveTotals.surcharge
      );
      if (!result.success) {
        setActionError(result.error || 'Não foi possível finalizar o recebimento.');
        return;
      }
      setSelectedComanda(null);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmCancelComanda = () => {
    if (!selectedComanda || selectedComanda.status !== 'aberta') return;
    cancelComanda(
      selectedComanda.id,
      cancelReasonInput.trim() || 'Cancelada manualmente no caixa'
    );
    setCancelModalOpen(false);
    setCancelReasonInput('');
    setSelectedComanda(null);
  };

  const handleConfirmRefundComanda = async () => {
    if (!selectedComanda || selectedComanda.status !== 'fechada' || isSubmitting) return;
    setActionError(null);
    setIsSubmitting(true);
    try {
      const res = await refundClosedComanda(
        selectedComanda.id,
        refundReasonInput.trim() || 'Estorno solicitado no caixa'
      );
      if (!res.success) {
        setActionError(res.error || 'Não foi possível estornar esta comanda.');
        setRefundModalOpen(false);
        return;
      }
      setRefundModalOpen(false);
      setRefundReasonInput('');
      setSelectedComanda(null);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReopenComanda = (id: string) => {
    reopenComanda(id);
    setSelectedComanda(null);
  };

  const getStatusBadgeProps = (status: Comanda['status']) => {
    switch (status) {
      case 'aberta':
        return {
          cls: 'bg-amber-100 text-amber-800 border-amber-300',
          label: 'Aberta no Caixa',
        };
      case 'fechada':
        return {
          cls: 'bg-emerald-100 text-emerald-800 border-emerald-200',
          label: 'Paga',
        };
      case 'estornada':
        return {
          cls: 'bg-purple-100 text-purple-800 border-purple-300',
          label: 'Estornada',
        };
      case 'cancelada':
      default:
        return {
          cls: 'bg-rose-100 text-rose-800 border-rose-300',
          label: 'Cancelada',
        };
    }
  };

  return (
    <div className="space-y-4">
      {/* Financial KPI Summary Header */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span>Faturamento Fechado</span>
            <DollarSign className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-xl font-extrabold text-slate-900 font-mono tabular-nums">
            R$ {financialMetrics.totalRevenue.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
          </p>
          <span className="text-[11px] text-slate-500">
            {financialMetrics.count} comandas recebidas
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span>Ticket Médio</span>
            <TrendingUp className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-xl font-extrabold text-slate-900 font-mono tabular-nums">
            R$ {financialMetrics.avgTicket.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
          </p>
          <span className="text-[11px] text-slate-500">Por atendimento concluído</span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span>Comissões Geradas</span>
            <Receipt className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-xl font-extrabold text-slate-900 font-mono tabular-nums">
            R$ {financialMetrics.totalCommissions.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
          </p>
          <span className="text-[11px] text-slate-500">
            Pendente de repasse: R$ {financialMetrics.pendingCommissions.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span>Margem Líquida Studio</span>
            <DollarSign className="w-4 h-4 text-purple-600" />
          </div>
          <p className="text-xl font-extrabold text-emerald-700 font-mono tabular-nums">
            R$ {financialMetrics.studioNet.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
          </p>
          <span className="text-[11px] text-slate-500">
            Após comissões{financialMetrics.totalCardFees > 0 ? ` e R$ ${financialMetrics.totalCardFees.toFixed(2)} em taxas` : ''}
          </span>
        </div>
      </div>

      {/* Cancellation / Refund Informational Banner if any exist */}
      {(cancelledCount > 0 || refundedCount > 0) && (
        <div className="bg-rose-50 border border-rose-200/80 rounded-xl px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-rose-800">
          <div className="flex items-center gap-2">
            <CalendarX className="w-4 h-4 text-rose-600 shrink-0" />
            <span>
              <strong>
                {cancelledCount} cancelada(s){refundedCount > 0 ? ` e ${refundedCount} estornada(s)` : ''}
              </strong>{' '}
              — desconsideradas do faturamento líquido e das comissões.
            </span>
          </div>
          {filterStatus !== 'cancelada' && cancelledCount > 0 && (
            <button
              onClick={() => setFilterStatus('cancelada')}
              className="text-xs font-semibold text-rose-700 hover:text-rose-900 underline whitespace-nowrap cursor-pointer"
            >
              Ver canceladas
            </button>
          )}
        </div>
      )}

      {/* Comandas Filter Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3 rounded-xl border border-slate-200 shadow-2xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => setFilterStatus('todas')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              filterStatus === 'todas'
                ? 'bg-slate-900 text-white shadow-2xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Todas ({activeComandas.length})
          </button>
          <button
            onClick={() => setFilterStatus('aberta')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              filterStatus === 'aberta'
                ? 'bg-amber-600 text-white shadow-2xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Abertas ({openCount})
          </button>
          <button
            onClick={() => setFilterStatus('fechada')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              filterStatus === 'fechada'
                ? 'bg-emerald-700 text-white shadow-2xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Fechadas ({closedCount})
          </button>
          <button
            onClick={() => setFilterStatus('cancelada')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1 ${
              filterStatus === 'cancelada'
                ? 'bg-rose-700 text-white shadow-2xs'
                : 'text-rose-700 hover:bg-rose-50'
            }`}
          >
            <XCircle className="w-3.5 h-3.5" />
            <span>Canceladas ({cancelledCount})</span>
          </button>
          {refundedCount > 0 && (
            <button
              onClick={() => setFilterStatus('estornada')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1 ${
                filterStatus === 'estornada'
                  ? 'bg-purple-700 text-white shadow-2xs'
                  : 'text-purple-700 hover:bg-purple-50'
              }`}
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>Estornadas ({refundedCount})</span>
            </button>
          )}
        </div>

        {/* Search input */}
        <div className="relative min-w-[200px] sm:w-64">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Buscar por cliente, ID..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-hidden focus:border-slate-400 focus:bg-white transition-all"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Comandas List */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredComandas.map((cmd) => {
          const isOpen = cmd.status === 'aberta';
          const isClosed = cmd.status === 'fechada';
          const isCancelled = cmd.status === 'cancelada';
          const isRefunded = cmd.status === 'estornada';
          const isVoided = isCancelled || isRefunded;
          const badge = getStatusBadgeProps(cmd.status);

          const linkedApp = cmd.appointmentId
            ? appointments.find((a) => a.id === cmd.appointmentId)
            : null;

          const paymentLabel =
            cmd.payments && cmd.payments.length > 1
              ? `MISTO (${cmd.payments.length}x)`
              : (cmd.paymentMethod || 'pix').toUpperCase();

          return (
            <div
              key={cmd.id}
              onClick={() => handleOpenComanda(cmd)}
              className={`bg-white rounded-xl border shadow-2xs p-4 flex flex-col justify-between cursor-pointer transition-all hover:border-slate-400 ${
                isOpen
                  ? 'border-amber-200 bg-amber-50/20'
                  : isRefunded
                  ? 'border-purple-200 bg-purple-50/15 opacity-90 hover:opacity-100'
                  : isCancelled
                  ? 'border-rose-200 bg-rose-50/15 opacity-90 hover:opacity-100'
                  : 'border-slate-200'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-[11px] font-mono tabular-nums text-slate-400">
                    Comanda #{cmd.id.replace('cmd_', '')}
                  </span>
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded border font-semibold flex items-center gap-1 ${badge.cls}`}
                  >
                    {isClosed && <CheckCircle2 className="w-3 h-3 text-emerald-600" />}
                    {isCancelled && <XCircle className="w-3 h-3 text-rose-600" />}
                    {isRefunded && <Undo2 className="w-3 h-3 text-purple-600" />}
                    <span>{badge.label}</span>
                  </span>
                </div>

                <h4 className="text-sm font-bold text-slate-900 truncate mb-0.5">
                  {cmd.clientName}
                </h4>
                <p className="text-xs text-slate-500 mb-2 truncate">
                  Atendido por{' '}
                  <span className="font-medium text-slate-700">
                    {getComandaProfessionalsLabel(cmd, activeProfessionals)}
                  </span>
                </p>

                {/* Cancelled / Refunded badge notice */}
                {isVoided && (
                  <div
                    className={`mb-2.5 p-2 border rounded-lg flex items-start gap-1.5 text-[11px] ${
                      isRefunded
                        ? 'bg-purple-100/70 border-purple-200 text-purple-900'
                        : 'bg-rose-100/70 border-rose-200 text-rose-800'
                    }`}
                  >
                    {isRefunded ? (
                      <Undo2 className="w-3.5 h-3.5 text-purple-600 shrink-0 mt-0.5" />
                    ) : (
                      <CalendarX className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <span className="font-bold block">
                        {isRefunded ? 'Recebimento Estornado' : 'Agendamento Cancelado'}
                      </span>
                      <span>
                        {isRefunded
                          ? cmd.refundReason || 'Estornado no caixa'
                          : cmd.cancelReason ||
                            (linkedApp?.notes
                              ? linkedApp.notes
                              : 'Cancelamento registrado no sistema')}
                      </span>
                    </div>
                  </div>
                )}

                {/* Items summary */}
                <div className="space-y-1.5 mb-3 bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                  {cmd.items.map((it) => {
                    const qty = Math.max(1, it.quantity || 1);
                    const lineTotal = fromCents(toCents(it.price) * qty);
                    const itemProName =
                      it.professionalName ||
                      (it.professionalId
                        ? activeProfessionals.find((p) => p.id === it.professionalId)?.name
                        : undefined);
                    return (
                      <div key={it.id} className="flex items-start justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <span
                            className={`text-slate-700 block truncate ${
                              isVoided ? 'line-through text-slate-400' : ''
                            }`}
                          >
                            {qty > 1 ? `${qty}x ` : ''}
                            {it.name}
                          </span>
                          {itemProName && (
                            <span className="text-[10px] text-slate-500 block truncate">
                              {itemProName}
                            </span>
                          )}
                        </div>
                        <span
                          className={`font-mono tabular-nums font-semibold shrink-0 ${
                            isVoided ? 'line-through text-slate-400' : 'text-slate-800'
                          }`}
                        >
                          R$ {lineTotal.toFixed(2)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Total & Action */}
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                <div>
                  <span className="text-[11px] text-slate-400 block">
                    {isVoided ? 'Valor Desconsiderado' : isClosed ? 'Total Recebido' : 'Total a Pagar'}
                  </span>
                  <div className="flex items-baseline gap-1.5">
                    <span
                      className={`font-mono tabular-nums ${
                        isVoided
                          ? 'text-sm font-semibold line-through text-slate-400'
                          : 'text-base font-extrabold text-slate-900'
                      }`}
                    >
                      R$ {cmd.total.toFixed(2)}
                    </span>
                    {isVoided && (
                      <span
                        className={`text-[11px] font-bold ${
                          isRefunded ? 'text-purple-700' : 'text-rose-700'
                        }`}
                      >
                        (R$ 0,00)
                      </span>
                    )}
                  </div>
                </div>

                {isOpen ? (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpenComanda(cmd);
                    }}
                    className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer shadow-2xs"
                  >
                    Fechar Caixa
                  </button>
                ) : isVoided ? (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpenComanda(cmd);
                    }}
                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1"
                  >
                    <Eye className="w-3.5 h-3.5 text-slate-500" />
                    <span>Detalhes</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-1 text-emerald-600 text-xs font-semibold">
                    <CheckCircle2 className="w-4 h-4" />
                    <span className="uppercase">{paymentLabel}</span>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {filteredComandas.length === 0 && (
        <div className="bg-white p-12 text-center rounded-xl border border-slate-200">
          <Receipt className="w-10 h-10 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-800">Nenhuma comanda encontrada</p>
          <p className="text-xs text-slate-500 mt-1">
            {filterStatus === 'cancelada'
              ? 'Não há comandas canceladas no momento.'
              : filterStatus === 'estornada'
              ? 'Não há comandas estornadas no momento.'
              : 'Novas comandas são geradas automaticamente ao criar agendamentos ou atendimentos.'}
          </p>
        </div>
      )}

      {/* POS / Comanda Checkout Modal */}
      {selectedComanda && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-50">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xl max-h-[92vh] overflow-y-auto animate-in fade-in zoom-in-95 duration-150">
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-white/95 backdrop-blur-xs sticky top-0 z-10">
              <div>
                <div className="flex items-center gap-2 mb-0.5">
                  <span className="text-[11px] font-mono text-slate-400">
                    Comanda #{selectedComanda.id.replace('cmd_', '')}
                  </span>
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded border font-semibold flex items-center gap-1 ${
                      getStatusBadgeProps(selectedComanda.status).cls
                    }`}
                  >
                    {selectedComanda.status === 'aberta' && 'Aberta no Caixa'}
                    {selectedComanda.status === 'fechada' && 'Paga e Fechada'}
                    {selectedComanda.status === 'cancelada' && 'Cancelada'}
                    {selectedComanda.status === 'estornada' && 'Estornada'}
                  </span>
                </div>
                <h3 className="text-base font-bold text-slate-900">
                  {selectedComanda.clientName}
                </h3>
                <span className="text-xs text-slate-500">
                  Profissionais: {getComandaProfessionalsLabel(selectedComanda, activeProfessionals)}
                </span>
              </div>
              <button
                onClick={() => setSelectedComanda(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[72vh] overflow-y-auto">
              {/* Action Error Banner */}
              {actionError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 font-semibold flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{actionError}</span>
                </div>
              )}

              {/* Cancelled / Refunded Notice Banner */}
              {selectedComanda.status === 'cancelada' && (
                <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl space-y-1.5 text-xs text-rose-900">
                  <div className="flex items-center gap-2 font-bold text-sm text-rose-800">
                    <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>Comanda Cancelada (Atendimento Desconsiderado)</span>
                  </div>
                  <p className="text-rose-700 leading-relaxed">
                    Esta comanda foi cancelada e não gera receita nem comissão.
                  </p>
                  {selectedComanda.cancelReason && (
                    <div className="pt-1.5 text-slate-800 flex items-start gap-1">
                      <span className="font-bold text-rose-800">Motivo:</span>
                      <span>{selectedComanda.cancelReason}</span>
                    </div>
                  )}
                </div>
              )}

              {selectedComanda.status === 'estornada' && (
                <div className="p-4 bg-purple-50 border border-purple-200 rounded-xl space-y-1.5 text-xs text-purple-900">
                  <div className="flex items-center gap-2 font-bold text-sm text-purple-800">
                    <Undo2 className="w-4 h-4 text-purple-600 shrink-0" />
                    <span>Comanda Estornada (Lançamento Revertido)</span>
                  </div>
                  <p className="text-purple-700 leading-relaxed">
                    O recebimento desta comanda foi estornado em {selectedComanda.refundedAt || 'data não informada'}. Ela não soma no caixa nem no saldo de comissões.
                  </p>
                  {selectedComanda.refundReason && (
                    <div className="pt-1 text-slate-800 flex items-start gap-1">
                      <span className="font-bold text-purple-800">Motivo:</span>
                      <span>{selectedComanda.refundReason}</span>
                    </div>
                  )}
                </div>
              )}

              {/* Itemized List */}
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-2">
                  Itens Consumidos (Serviços &amp; Produtos)
                </label>
                <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
                  {(selectedComandaSplit?.itemsBreakdown || []).map((bd) => {
                    const it = bd.item;
                    const qty = Math.max(1, it.quantity || 1);
                    const isVoided =
                      selectedComanda.status === 'cancelada' ||
                      selectedComanda.status === 'estornada';
                    return (
                      <div
                        key={it.id}
                        className="p-3 flex items-center justify-between gap-3 text-xs hover:bg-slate-50"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] uppercase font-semibold text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded shrink-0">
                              {it.type}
                            </span>
                            <span
                              className={`font-semibold truncate ${
                                isVoided ? 'line-through text-slate-400' : 'text-slate-800'
                              }`}
                            >
                              {qty > 1 ? `${qty}x ` : ''}
                              {it.name}
                            </span>
                            {selectedComanda.status === 'fechada' && it.payoutStatus === 'pago' && (
                              <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 font-bold uppercase">
                                Repassado
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500">
                            {bd.professionalName}
                            {qty > 1 && (
                              <span className="font-mono text-slate-400">
                                {' '}
                                · Unit. R$ {it.price.toFixed(2)}
                              </span>
                            )}
                            {bd.commissionPercentage > 0 && !isVoided && (
                              <span className="font-mono tabular-nums text-slate-400">
                                {' '}
                                · Comissão {bd.commissionPercentage.toFixed(0)}% (R${' '}
                                {bd.commissionAmount.toFixed(2)})
                              </span>
                            )}
                          </p>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span
                            className={`font-mono tabular-nums font-bold ${
                              isVoided ? 'line-through text-slate-400' : 'text-slate-900'
                            }`}
                          >
                            R$ {bd.grossAmount.toFixed(2)}
                          </span>
                          {selectedComanda.status === 'aberta' && (
                            <button
                              onClick={() => handleRemoveItem(it.id)}
                              className="text-slate-400 hover:text-rose-600 p-1 cursor-pointer"
                              title="Remover item"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Add item inline */}
              {selectedComanda.status === 'aberta' && (
                <form
                  onSubmit={handleAddItemToComanda}
                  className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-700">
                      + Adicionar Produto ou Serviço Extra na Comanda
                    </span>
                    {newItemType === 'servico' && activeServices.length > 0 && (
                      <select
                        value={newItemServiceId}
                        onChange={(e) => {
                          const srvId = e.target.value;
                          setNewItemServiceId(srvId);
                          const srv = activeServices.find((s) => s.id === srvId);
                          if (srv) {
                            setNewItemName(srv.name);
                            setNewItemPrice(srv.price);
                          }
                        }}
                        className="px-2 py-1 border border-slate-200 rounded-lg bg-white text-[11px] text-slate-700"
                      >
                        <option value="">Preencher do catálogo...</option>
                        {activeServices.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} (R$ {s.price.toFixed(2)})
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      placeholder="Ex: Pomada Matte / Escova / Barba"
                      value={newItemName}
                      onChange={(e) => setNewItemName(e.target.value)}
                      className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                    />
                    <select
                      value={newItemType}
                      onChange={(e) => {
                        const t = e.target.value as 'servico' | 'produto';
                        setNewItemType(t);
                        if (t === 'produto') {
                          setNewItemServiceId('');
                        } else if (!newItemProId) {
                          setNewItemProId(
                            selectedComanda.professionalId || activeProfessionals[0]?.id || ''
                          );
                        }
                      }}
                      className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="produto">Produto Home Care</option>
                      <option value="servico">Serviço Adicional</option>
                    </select>
                    <select
                      value={newItemProId}
                      onChange={(e) => setNewItemProId(e.target.value)}
                      className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="">Sem profissional (Venda Balcão)</option>
                      {activeProfessionals.map((pro) => (
                        <option key={pro.id} value={pro.id}>
                          Prof.: {pro.name}
                        </option>
                      ))}
                    </select>
                    <div className="flex gap-1.5">
                      <input
                        type="number"
                        min={1}
                        max={99}
                        value={newItemQuantity}
                        onChange={(e) =>
                          setNewItemQuantity(Math.max(1, Math.round(Number(e.target.value) || 1)))
                        }
                        title="Quantidade"
                        className="w-14 px-2 py-1.5 border border-slate-200 rounded-lg bg-white font-mono tabular-nums text-center"
                      />
                      <input
                        type="number"
                        min={0.01}
                        step="0.01"
                        inputMode="decimal"
                        placeholder="R$ Unit."
                        value={newItemPrice}
                        onChange={(e) =>
                          setNewItemPrice(parseFloat(e.target.value.replace(',', '.')) || 0)
                        }
                        className="w-24 px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white font-mono tabular-nums"
                      />
                      <button
                        type="submit"
                        className="flex-1 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg font-semibold cursor-pointer"
                      >
                        Incluir
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {/* Discount, Surcharge and Payment Method Selection */}
              {selectedComanda.status === 'aberta' ? (
                <div className="space-y-3 pt-2 border-t border-slate-100">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="flex items-center justify-between gap-2 bg-slate-50 px-3 py-2 rounded-xl border border-slate-200">
                      <label className="text-xs font-semibold text-slate-700">
                        Desconto (R$):
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={liveTotals.subtotal}
                        step="0.01"
                        inputMode="decimal"
                        value={discountAmount}
                        onChange={(e) => {
                          const parsed = parseFloat(e.target.value.replace(',', '.'));
                          const safeCents = clampCents(
                            toCents(Number.isFinite(parsed) ? parsed : 0),
                            0,
                            toCents(liveTotals.subtotal)
                          );
                          setDiscountAmount(fromCents(safeCents));
                        }}
                        className="w-24 px-2 py-1 text-xs bg-white border border-slate-200 rounded-lg font-mono tabular-nums text-right"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2 bg-slate-50 px-3 py-2 rounded-xl border border-slate-200">
                      <label className="text-xs font-semibold text-slate-700">
                        Acréscimo / Taxa (R$):
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        inputMode="decimal"
                        value={surchargeAmount}
                        onChange={(e) => {
                          const parsed = parseFloat(e.target.value.replace(',', '.'));
                          const safeCents = Math.max(
                            0,
                            toCents(Number.isFinite(parsed) ? parsed : 0)
                          );
                          setSurchargeAmount(fromCents(safeCents));
                        }}
                        className="w-24 px-2 py-1 text-xs bg-white border border-slate-200 rounded-lg font-mono tabular-nums text-right"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <label className="text-xs font-semibold text-slate-700">
                        Forma de Pagamento:
                      </label>
                      <button
                        type="button"
                        onClick={() => handleToggleSplitMode(!isSplitPayment)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                          isSplitPayment
                            ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <Split className="w-3.5 h-3.5" />
                        <span>
                          {isSplitPayment ? 'Usar Pagamento Único' : 'Dividir Pagamento'}
                        </span>
                      </button>
                    </div>

                    {!isSplitPayment ? (
                      <div className="space-y-2.5">
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          {PAYMENT_OPTIONS.map((m) => {
                            const Icon = m.icon;
                            const isSelected = paymentMethod === m.id;
                            return (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => setPaymentMethod(m.id)}
                                className={`p-2.5 rounded-xl border text-xs font-semibold flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                                  isSelected
                                    ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                                }`}
                              >
                                <Icon className="w-4 h-4" />
                                <span>{m.label}</span>
                              </button>
                            );
                          })}
                        </div>

                        {(paymentMethod === 'cartao_credito' ||
                          paymentMethod === 'cartao_debito') && (
                          <div className="flex items-center justify-between bg-slate-50 px-3 py-2 rounded-xl border border-slate-200 text-xs">
                            <span className="text-slate-600">
                              Taxa da Maquininha (%) — deduzida apenas da margem do studio:
                            </span>
                            <input
                              type="number"
                              min={0}
                              max={30}
                              step="0.1"
                              value={singleFeePercent}
                              onChange={(e) => setSingleFeePercent(e.target.value)}
                              className="w-20 px-2 py-1 border border-slate-200 rounded-lg bg-white font-mono text-right"
                            />
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
                        {splitRows.map((row, idx) => (
                          <div
                            key={row.id}
                            className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-white p-2 rounded-lg border border-slate-200 text-xs"
                          >
                            <select
                              value={row.method}
                              onChange={(e) => {
                                const method = e.target.value as PaymentMethodType;
                                setSplitRows((prev) =>
                                  prev.map((r) => (r.id === row.id ? { ...r, method } : r))
                                );
                              }}
                              className="sm:col-span-4 px-2 py-1.5 border border-slate-200 rounded-lg bg-white font-medium"
                            >
                              {PAYMENT_OPTIONS.map((opt) => (
                                <option key={opt.id} value={opt.id}>
                                  {opt.shortLabel}
                                </option>
                              ))}
                            </select>

                            <div className="sm:col-span-4 flex items-center gap-1">
                              <span className="text-slate-400 text-[11px]">R$</span>
                              <input
                                type="number"
                                min={0}
                                step="0.01"
                                value={row.amount}
                                onChange={(e) => {
                                  const amount = e.target.value;
                                  setSplitRows((prev) =>
                                    prev.map((r) => (r.id === row.id ? { ...r, amount } : r))
                                  );
                                }}
                                className="w-full px-2 py-1 border border-slate-200 rounded-lg font-mono tabular-nums text-right"
                              />
                            </div>

                            <div className="sm:col-span-3 flex items-center gap-1">
                              <span className="text-slate-400 text-[10px]">Taxa%</span>
                              <input
                                type="number"
                                min={0}
                                max={30}
                                step="0.1"
                                value={row.feePercent}
                                onChange={(e) => {
                                  const feePercent = e.target.value;
                                  setSplitRows((prev) =>
                                    prev.map((r) => (r.id === row.id ? { ...r, feePercent } : r))
                                  );
                                }}
                                className="w-full px-2 py-1 border border-slate-200 rounded-lg font-mono tabular-nums text-right"
                              />
                            </div>

                            <div className="sm:col-span-1 flex justify-end">
                              {splitRows.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSplitRows((prev) => prev.filter((r) => r.id !== row.id))
                                  }
                                  className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                                  title="Remover parcela"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        ))}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setSplitRows((prev) => [
                                  ...prev,
                                  {
                                    id: `row_${Date.now()}`,
                                    method: 'dinheiro',
                                    amount: Math.max(0, fromCents(splitDiffCents)).toFixed(2),
                                    feePercent: '0',
                                    reference: '',
                                  },
                                ])
                              }
                              className="inline-flex items-center gap-1 px-2 py-1 bg-white border border-slate-200 rounded-md font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                              <span>Adicionar Meio</span>
                            </button>
                            {splitDiffCents !== 0 && splitRows.length > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  const lastIdx = splitRows.length - 1;
                                  const lastCents = toCents(
                                    parseFloat(splitRows[lastIdx].amount.replace(',', '.')) || 0
                                  );
                                  const adjusted = Math.max(0, lastCents + splitDiffCents);
                                  setSplitRows((prev) =>
                                    prev.map((r, i) =>
                                      i === lastIdx
                                        ? { ...r, amount: fromCents(adjusted).toFixed(2) }
                                        : r
                                    )
                                  );
                                }}
                                className="px-2 py-1 bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-md font-semibold cursor-pointer"
                              >
                                Ajustar Restante
                              </button>
                            )}
                          </div>

                          <span
                            className={`font-mono font-bold ${
                              splitDiffCents === 0 ? 'text-emerald-700' : 'text-rose-600'
                            }`}
                          >
                            {splitDiffCents === 0
                              ? 'Soma conferida (100%)'
                              : splitDiffCents > 0
                              ? `Falta R$ ${fromCents(splitDiffCents).toFixed(2)}`
                              : `Excedente R$ ${fromCents(Math.abs(splitDiffCents)).toFixed(2)}`}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ) : selectedComanda.status === 'fechada' ? (
                <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold">Comanda Paga e Fechada</span>
                    <span className="font-mono tabular-nums text-[11px] text-emerald-700">
                      {selectedComanda.closedAt}
                    </span>
                  </div>
                  {selectedComanda.payments && selectedComanda.payments.length > 0 ? (
                    <div className="space-y-1 pt-1 border-t border-emerald-200/70">
                      {selectedComanda.payments.map((p) => (
                        <div key={p.id} className="flex items-center justify-between text-[11px]">
                          <span className="uppercase font-semibold">{p.method}</span>
                          <span className="font-mono">
                            R$ {p.amount.toFixed(2)}
                            {(p.feeAmount || 0) > 0 && ` (taxa R$ ${p.feeAmount!.toFixed(2)})`}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <span>
                      Forma de pagamento: {selectedComanda.paymentMethod?.toUpperCase()}
                    </span>
                  )}
                </div>
              ) : null}

              {/* Rateio por Profissional & Comissões */}
              {selectedComanda.status !== 'cancelada' &&
                selectedComanda.status !== 'estornada' &&
                selectedComandaSplit &&
                selectedComandaSplit.byProfessional.length > 0 && (
                  <div className="border border-slate-200 rounded-xl overflow-hidden text-xs">
                    <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                      <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-slate-500" />
                        <span>Rateio por Profissional &amp; Comissões</span>
                      </span>
                      {liveTotals.discount > 0 && (
                        <span className="text-[10px] text-slate-500">
                          Desconto rateado proporcionalmente
                        </span>
                      )}
                    </div>
                    <div className="divide-y divide-slate-100 bg-white">
                      {selectedComandaSplit.byProfessional.map((proSplit) => (
                        <div
                          key={proSplit.professionalId}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-800 truncate">
                              {proSplit.professionalName}
                            </p>
                            <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                              {proSplit.itemsCount} {proSplit.itemsCount === 1 ? 'item' : 'itens'} ·
                              Base líquida: R$ {proSplit.netRevenue.toFixed(2)}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <span className="font-mono tabular-nums font-bold text-slate-900 block">
                              R$ {proSplit.commissionAmount.toFixed(2)}
                            </span>
                            <span className="text-[10px] text-slate-500 font-mono tabular-nums">
                              Comissão ({proSplit.effectiveCommissionRate.toFixed(0)}%)
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="px-3.5 py-2 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-600">
                        Total Comissões:{' '}
                        <strong className="font-mono tabular-nums text-slate-900">
                          R$ {selectedComandaSplit.totalCommissions.toFixed(2)}
                        </strong>
                      </span>
                      {liveTotals.cardFee > 0 && (
                        <span className="text-slate-500">
                          Taxa Cartão:{' '}
                          <strong className="font-mono tabular-nums">
                            - R$ {liveTotals.cardFee.toFixed(2)}
                          </strong>
                        </span>
                      )}
                      <span className="text-emerald-700 font-semibold">
                        Líquido Studio:{' '}
                        <strong className="font-mono tabular-nums">
                          R$ {selectedComandaSplit.studioNetRevenue.toFixed(2)}
                        </strong>
                      </span>
                    </div>
                  </div>
                )}

              {/* Totals Summary */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-1.5 text-xs">
                <div className="flex justify-between text-slate-500">
                  <span>Subtotal:</span>
                  <span
                    className={`font-mono tabular-nums ${
                      selectedComanda.status === 'cancelada' ||
                      selectedComanda.status === 'estornada'
                        ? 'line-through'
                        : ''
                    }`}
                  >
                    R$ {liveTotals.subtotal.toFixed(2)}
                  </span>
                </div>
                {liveTotals.discount > 0 &&
                  selectedComanda.status !== 'cancelada' &&
                  selectedComanda.status !== 'estornada' && (
                    <div className="flex justify-between text-rose-600">
                      <span>Desconto concedido:</span>
                      <span className="font-mono tabular-nums">
                        - R$ {liveTotals.discount.toFixed(2)}
                      </span>
                    </div>
                  )}
                {liveTotals.surcharge > 0 &&
                  selectedComanda.status !== 'cancelada' &&
                  selectedComanda.status !== 'estornada' && (
                    <div className="flex justify-between text-indigo-700">
                      <span>Acréscimo / Taxa adicional:</span>
                      <span className="font-mono tabular-nums">
                        + R$ {liveTotals.surcharge.toFixed(2)}
                      </span>
                    </div>
                  )}
                <div className="flex justify-between text-sm font-extrabold text-slate-900 pt-2 border-t border-slate-200">
                  <span>
                    {selectedComanda.status === 'cancelada' ||
                    selectedComanda.status === 'estornada'
                      ? 'Status Financeiro:'
                      : 'Total Final:'}
                  </span>
                  <div className="text-right">
                    {selectedComanda.status === 'cancelada' ? (
                      <span className="text-rose-700 font-extrabold">CANCELADA (R$ 0,00)</span>
                    ) : selectedComanda.status === 'estornada' ? (
                      <span className="text-purple-700 font-extrabold">ESTORNADA (R$ 0,00)</span>
                    ) : (
                      <span className="font-mono tabular-nums text-base">
                        R$ {liveTotals.total.toFixed(2)}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {receiptFeedback && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 font-semibold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{receiptFeedback}</span>
                </div>
              )}
            </div>

            {/* Modal Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-4 border-t border-slate-100 bg-slate-50/60">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedComanda(null)}
                  className="px-4 py-2 border border-slate-200 text-slate-600 hover:bg-slate-100 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Voltar
                </button>

                {selectedComanda.status === 'aberta' && (
                  <button
                    type="button"
                    onClick={() => setCancelModalOpen(true)}
                    className="px-3 py-2 text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-200 rounded-lg text-xs font-semibold cursor-pointer flex items-center gap-1.5"
                  >
                    <Ban className="w-3.5 h-3.5" />
                    <span>Cancelar Comanda</span>
                  </button>
                )}

                {selectedComanda.status === 'fechada' && canManageRefund && (
                  <button
                    type="button"
                    onClick={() => setRefundModalOpen(true)}
                    className="px-3 py-2 text-purple-700 hover:bg-purple-50 border border-transparent hover:border-purple-200 rounded-lg text-xs font-semibold cursor-pointer flex items-center gap-1.5"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                    <span>Estornar</span>
                  </button>
                )}
              </div>

              {selectedComanda.status === 'aberta' ? (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleFinalizePayment}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors cursor-pointer flex items-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {isSubmitting
                      ? 'Processando...'
                      : `Confirmar Recebimento (R$ ${liveTotals.total.toFixed(2)})`}
                  </span>
                </button>
              ) : selectedComanda.status === 'fechada' ? (
                <button
                  type="button"
                  onClick={() => {
                    setReceiptFeedback(
                      `Comprovante emitido com sucesso para ${selectedComanda.clientName}.`
                    );
                  }}
                  className="px-4 py-2 bg-slate-900 text-white rounded-lg text-xs font-semibold flex items-center gap-2 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>Imprimir / Enviar Recibo</span>
                </button>
              ) : selectedComanda.status === 'cancelada' ? (
                <button
                  type="button"
                  onClick={() => handleReopenComanda(selectedComanda.id)}
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reabrir no Caixa</span>
                </button>
              ) : null}
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal to Cancel Comanda */}
      {cancelModalOpen && selectedComanda && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-60">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full p-5 space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-rose-100 rounded-xl text-rose-700">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-base font-bold text-slate-900">
                  Cancelar Comanda #{selectedComanda.id.replace('cmd_', '')}?
                </h4>
                <p className="text-xs text-slate-500">Cliente: {selectedComanda.clientName}</p>
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Ao cancelar esta comanda, ela será marcada como cancelada e desconsiderada do faturamento e cobrança. O agendamento correspondente também será marcado como cancelado.
            </p>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Motivo do cancelamento (opcional):
              </label>
              <input
                type="text"
                placeholder="Ex: Cliente desistiu / Imprevisto"
                value={cancelReasonInput}
                onChange={(e) => setCancelReasonInput(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setCancelModalOpen(false);
                  setCancelReasonInput('');
                }}
                className="px-3.5 py-1.5 border border-slate-200 text-slate-600 hover:bg-slate-50 rounded-lg text-xs font-semibold"
              >
                Voltar
              </button>
              <button
                type="button"
                onClick={handleConfirmCancelComanda}
                className="px-4 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold shadow-xs"
              >
                Confirmar Cancelamento
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal to Refund Closed Comanda */}
      {refundModalOpen && selectedComanda && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-60">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full p-5 space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-purple-100 rounded-xl text-purple-700">
                <Undo2 className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-base font-bold text-slate-900">
                  Estornar Comanda #{selectedComanda.id.replace('cmd_', '')}?
                </h4>
                <p className="text-xs text-slate-500">
                  Cliente: {selectedComanda.clientName} · R$ {selectedComanda.total.toFixed(2)}
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              O estorno anula o recebimento desta comanda no caixa, remove a receita dos relatórios e estorna as comissões pendentes vinculadas. Comandas com comissão já repassada não podem ser estornadas.
            </p>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Motivo do estorno:
              </label>
              <input
                type="text"
                placeholder="Ex: Lançamento em duplicidade / Devolução"
                value={refundReasonInput}
                onChange={(e) => setRefundReasonInput(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setRefundModalOpen(false);
                  setRefundReasonInput('');
                }}
                className="px-3.5 py-1.5 border border-slate-200 text-slate-600 hover:bg-slate-50 rounded-lg text-xs font-semibold"
              >
                Voltar
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleConfirmRefundComanda}
                className="px-4 py-1.5 bg-purple-700 hover:bg-purple-800 disabled:opacity-50 text-white rounded-lg text-xs font-semibold shadow-xs"
              >
                {isSubmitting ? 'Estornando...' : 'Confirmar Estorno'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
