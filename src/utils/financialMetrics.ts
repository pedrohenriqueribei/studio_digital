import { Appointment, Comanda, PaymentMethodType, Professional, Service } from '../types';
import { getComandaProfessionalSplit, isAppointmentCoveredByClosedComanda } from './commissions';
import { enumerateDateRange, toStudioDateString } from './date';
import { distributeProportionalCents, fromCents, toCents } from './money';

export interface PaymentBreakdownRow {
  method: PaymentMethodType;
  label: string;
  amount: number;
  percentage: number;
  color: string;
}

export interface DailyCashPoint {
  date: string;
  realizedRevenue: number;
  scheduledRevenue: number;
  commissions: number;
  cardFees: number;
  netProfit: number;
  transactionsCount: number;
}

export interface CashRevenueAggregation {
  realizedCashRevenue: number;
  scheduledForecastRevenue: number;
  totalWithForecast: number;
  commissionsTotal: number;
  cardFeesTotal: number;
  studioNetProfit: number;
  closedComandasCount: number;
  paymentBreakdown: PaymentBreakdownRow[];
  dailySeries: DailyCashPoint[];
}

const PAYMENT_METHOD_META: Record<
  PaymentMethodType,
  { label: string; color: string }
> = {
  pix: { label: 'PIX Instantâneo', color: '#10b981' },
  cartao_credito: { label: 'Cartão de Crédito', color: '#3b82f6' },
  cartao_debito: { label: 'Cartão de Débito', color: '#8b5cf6' },
  dinheiro: { label: 'Dinheiro em Espécie', color: '#f59e0b' },
};

export function formatBRL(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(Number.isFinite(value) ? value : 0);
}

/**
 * Retorna a data de regime de caixa (YYYY-MM-DD em America/Sao_Paulo).
 * Para comandas fechadas, utiliza exclusivamente `closedAt` (com fallback apenas se ausente em dados legados).
 */
export function getComandaCashDate(comanda: Comanda): string {
  if (comanda.status === 'fechada') {
    return toStudioDateString(comanda.closedAt || comanda.createdAt);
  }
  return toStudioDateString(comanda.createdAt);
}

/**
 * Extrai os valores em centavos por meio de pagamento de uma comanda,
 * suportando tanto pagamentos divididos (`payments`) quanto o campo legado (`paymentMethod`).
 * Se `scopedCents` for fornecido (ex.: recorte de um único profissional), rateia proporcionalmente.
 */
export function getPaymentBreakdownFromComanda(
  comanda: Comanda,
  scopedCents?: number
): Record<PaymentMethodType, number> {
  const breakdown: Record<PaymentMethodType, number> = {
    pix: 0,
    cartao_credito: 0,
    cartao_debito: 0,
    dinheiro: 0,
  };

  const targetCents =
    typeof scopedCents === 'number'
      ? Math.max(0, Math.round(scopedCents))
      : Math.max(0, toCents(comanda.total || 0));

  if (targetCents <= 0) return breakdown;

  if (comanda.payments && comanda.payments.length > 0) {
    const rawWeights = comanda.payments.map((p) => Math.max(0, toCents(p.amount)));
    const totalPaymentsCents = rawWeights.reduce((acc, w) => acc + w, 0);

    if (typeof scopedCents !== 'number' && totalPaymentsCents === targetCents) {
      comanda.payments.forEach((p, idx) => {
        if (p.method in breakdown) {
          breakdown[p.method] += rawWeights[idx];
        }
      });
      return breakdown;
    }

    const allocated = distributeProportionalCents(targetCents, rawWeights);
    comanda.payments.forEach((p, idx) => {
      if (p.method in breakdown) {
        breakdown[p.method] += allocated[idx];
      }
    });
    return breakdown;
  }

  const fallbackMethod: PaymentMethodType = comanda.paymentMethod || 'pix';
  if (fallbackMethod in breakdown) {
    breakdown[fallbackMethod] += targetCents;
  }
  return breakdown;
}

/**
 * Agrega faturamento em regime de caixa (realizado) + previsão de agendamentos descobertos
 * no intervalo [startDate, endDate] (YYYY-MM-DD em America/Sao_Paulo).
 */
export function aggregateCashRevenue(params: {
  comandas: Comanda[];
  appointments: Appointment[];
  services: Service[];
  professionals: Professional[];
  startDate: string;
  endDate: string;
  professionalId?: string;
}): CashRevenueAggregation {
  const {
    comandas,
    appointments,
    services,
    professionals,
    startDate,
    endDate,
    professionalId,
  } = params;

  const dates = enumerateDateRange(startDate, endDate);
  const dailyMap = new Map<
    string,
    {
      realizedCents: number;
      scheduledCents: number;
      commissionsCents: number;
      cardFeesCents: number;
      txCount: number;
    }
  >();

  dates.forEach((d) => {
    dailyMap.set(d, {
      realizedCents: 0,
      scheduledCents: 0,
      commissionsCents: 0,
      cardFeesCents: 0,
      txCount: 0,
    });
  });

  const paymentCentsByMethod: Record<PaymentMethodType, number> = {
    pix: 0,
    cartao_credito: 0,
    cartao_debito: 0,
    dinheiro: 0,
  };

  let realizedCents = 0;
  let scheduledCents = 0;
  let commissionsCents = 0;
  let cardFeesCents = 0;
  let closedComandasCount = 0;

  const closedComandas = comandas.filter((c) => c.status === 'fechada');

  closedComandas.forEach((cmd) => {
    const cashDate = getComandaCashDate(cmd);
    if (!cashDate || cashDate < startDate || cashDate > endDate) return;

    const split = getComandaProfessionalSplit(cmd, services, professionals);
    let revCents = 0;
    let commCents = 0;
    let feeCents = 0;

    if (professionalId && professionalId !== 'all') {
      const proSlice = split.byProfessional.find((p) => p.professionalId === professionalId);
      if (!proSlice) return;
      revCents = toCents(proSlice.netRevenue);
      commCents = toCents(proSlice.commissionAmount);
      const totalCmdCents = Math.max(1, toCents(cmd.total || split.totalRevenue));
      feeCents = Math.round((toCents(cmd.cardFeeTotal || 0) * revCents) / totalCmdCents);
    } else {
      revCents = toCents(split.totalRevenue);
      commCents = toCents(split.totalCommissions);
      feeCents = Math.max(0, toCents(cmd.cardFeeTotal || 0));
    }

    closedComandasCount += 1;
    realizedCents += revCents;
    commissionsCents += commCents;
    cardFeesCents += feeCents;

    const payParts = getPaymentBreakdownFromComanda(
      cmd,
      professionalId && professionalId !== 'all' ? revCents : undefined
    );
    (Object.keys(payParts) as PaymentMethodType[]).forEach((m) => {
      paymentCentsByMethod[m] += payParts[m];
    });

    const dayBucket = dailyMap.get(cashDate);
    if (dayBucket) {
      dayBucket.realizedCents += revCents;
      dayBucket.commissionsCents += commCents;
      dayBucket.cardFeesCents += feeCents;
      dayBucket.txCount += 1;
    }
  });

  // Previsão de agendamentos abertos ou pagos avulsos sem comanda associada
  appointments.forEach((app) => {
    if (app.status === 'cancelado') return;
    if (professionalId && professionalId !== 'all' && app.professionalId !== professionalId) return;

    const appDate = toStudioDateString(app.date);
    if (!appDate || appDate < startDate || appDate > endDate) return;

    if (isAppointmentCoveredByClosedComanda(app, closedComandas)) return;

    // Se há comanda aberta cobrindo este agendamento, evitamos duplicar previsão se necessário,
    // mas aqui contamos valor previsto apenas para agenda sem comanda fechada.
    const priceCents = Math.max(0, toCents(app.price || 0));
    const dayBucket = dailyMap.get(appDate);

    if (app.paymentStatus === 'pago') {
      realizedCents += priceCents;
      if (dayBucket) {
        dayBucket.realizedCents += priceCents;
        dayBucket.txCount += 1;
      }
    } else {
      scheduledCents += priceCents;
      if (dayBucket) {
        dayBucket.scheduledCents += priceCents;
      }
    }
  });

  const totalPaidCents = Object.values(paymentCentsByMethod).reduce((a, b) => a + b, 0);
  const paymentBreakdown: PaymentBreakdownRow[] = (
    Object.keys(PAYMENT_METHOD_META) as PaymentMethodType[]
  )
    .map((method) => {
      const amountCents = paymentCentsByMethod[method];
      return {
        method,
        label: PAYMENT_METHOD_META[method].label,
        amount: fromCents(amountCents),
        percentage:
          totalPaidCents > 0 ? Math.round((amountCents / totalPaidCents) * 100) : 0,
        color: PAYMENT_METHOD_META[method].color,
      };
    })
    .filter((row) => row.amount > 0);

  const dailySeries: DailyCashPoint[] = Array.from(dailyMap.entries()).map(
    ([date, b]) => ({
      date,
      realizedRevenue: fromCents(b.realizedCents),
      scheduledRevenue: fromCents(b.scheduledCents),
      commissions: fromCents(b.commissionsCents),
      cardFees: fromCents(b.cardFeesCents),
      netProfit: fromCents(
        Math.max(0, b.realizedCents - b.commissionsCents - b.cardFeesCents)
      ),
      transactionsCount: b.txCount,
    })
  );

  const studioNetCents = Math.max(0, realizedCents - commissionsCents - cardFeesCents);

  return {
    realizedCashRevenue: fromCents(realizedCents),
    scheduledForecastRevenue: fromCents(scheduledCents),
    totalWithForecast: fromCents(realizedCents + scheduledCents),
    commissionsTotal: fromCents(commissionsCents),
    cardFeesTotal: fromCents(cardFeesCents),
    studioNetProfit: fromCents(studioNetCents),
    closedComandasCount,
    paymentBreakdown,
    dailySeries,
  };
}
