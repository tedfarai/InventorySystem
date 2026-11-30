import { CurrencyCode, MovementLogEntry, StockItem } from '../types';
import { getExchangeRate } from './currencyUtils';
import { addDaysToIsoDate, formatLocalDateIso } from './stockForecastService';

export type ReorderRunwayUrgency =
  | 'OUT_OF_STOCK'
  | 'CRITICAL'
  | 'WARNING'
  | 'HEALTHY'
  | 'NO_TREND';

export type ConsumptionTrendDirection =
  | 'ACCELERATING'
  | 'STEADY'
  | 'EASING'
  | 'NO_MOVEMENT';

export interface PredictiveReorderOptions {
  /** Historical lookback window in days (clamped to 14–365, default 90). */
  lookbackDays?: number;
  /** Supplier replenishment lead time in days (clamped to 1–60, default 7). */
  leadTimeDays?: number;
  /** Optional anchor date (ISO YYYY-MM-DD or Date) for deterministic evaluation. */
  referenceDate?: Date | string;
  /** Target currency for estimated reorder cost calculations. */
  baseCurrency?: CurrencyCode;
}

export interface PredictiveReorderItem {
  item: StockItem;
  itemID: string;
  itemName: string;
  category: StockItem['Category'] | string;
  unit: string;
  currentQty: number;
  reorderLevel: number;
  /** Total outbound units (issues + negative adjustments) recorded inside lookback window. */
  outboundUnitsInWindow: number;
  /** Total inbound units (deliveries + positive adjustments) recorded inside lookback window. */
  inboundUnitsInWindow: number;
  /** Number of outbound movement transactions in lookback window. */
  outboundTransactionCount: number;
  /** Average daily outbound consumption over the full lookback window. */
  overallDailyBurn: number;
  /** Average daily outbound consumption over the older half of the lookback window. */
  baselineDailyBurn: number;
  /** Average daily outbound consumption over the recent half of the lookback window. */
  recentDailyBurn: number;
  /** Trend-adjusted daily burn rate used to project stockout runway. */
  projectedDailyBurn: number;
  /** Percentage shift from baseline half to recent half (null if baseline burn was 0). */
  trendChangePct: number | null;
  trendDirection: ConsumptionTrendDirection;
  /** Estimated whole days until stock reaches 0 units; null if no outbound movement exists and Qty > 0. */
  daysUntilStockout: number | null;
  /** Exact fractional days until stock reaches 0 units; null if no outbound movement exists and Qty > 0. */
  exactDaysUntilStockout: number | null;
  /** Estimated whole days until stock hits or breaches ReorderLevel; null if no outbound movement and above threshold. */
  daysUntilSafetyBreach: number | null;
  /** Estimated ISO date (YYYY-MM-DD) when stock runs out, or null when no outbound trend. */
  estimatedStockoutDateIso: string | null;
  /** Recommended latest ISO date to place reorder accounting for leadTimeDays, or null if healthy/no trend. */
  orderByDateIso: string | null;
  /** Suggested reorder quantity in item units (0 when coverage is healthy or dormant). */
  suggestedReorderQty: number;
  estimatedReorderCostUsd: number;
  estimatedReorderCostZwg: number;
  urgency: ReorderRunwayUrgency;
  lastOutboundDateIso: string | null;
  lastInboundDateIso: string | null;
  reasonSummary: string;
}

export interface PredictiveReorderReport {
  referenceDateIso: string;
  lookbackDays: number;
  leadTimeDays: number;
  outOfStockCount: number;
  criticalCount: number;
  warningCount: number;
  healthyCount: number;
  noTrendCount: number;
  acceleratingCount: number;
  totalSuggestedUnits: number;
  totalSuggestedCostUsd: number;
  totalSuggestedCostZwg: number;
  soonestRunoutItem: PredictiveReorderItem | null;
  items: PredictiveReorderItem[];
}

const RECENT_WEIGHT = 0.65;
const BASELINE_WEIGHT = 0.35;

function roundTo(value: number, decimals = 2): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

function resolveReferenceDateIso(referenceDate?: Date | string): string {
  if (typeof referenceDate === 'string') {
    const match = /^(\d{4}-\d{2}-\d{2})/.exec(referenceDate.trim());
    if (match) return match[1];
    const parsed = new Date(referenceDate);
    if (!Number.isNaN(parsed.getTime())) return formatLocalDateIso(parsed);
  } else if (referenceDate instanceof Date && !Number.isNaN(referenceDate.getTime())) {
    return formatLocalDateIso(referenceDate);
  }
  return formatLocalDateIso(new Date());
}

function extractIsoDate(timestamp?: string): string | null {
  if (!timestamp || typeof timestamp !== 'string') return null;
  const trimmed = timestamp.trim();
  const isoMatch = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
  if (isoMatch) return isoMatch[1];
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return formatLocalDateIso(parsed);
}

interface ItemMovementAccumulator {
  priorOutbound: number;
  recentOutbound: number;
  totalOutbound: number;
  totalInbound: number;
  outboundCount: number;
  lastOutboundDateIso: string | null;
  lastInboundDateIso: string | null;
}

const URGENCY_ORDER: Record<ReorderRunwayUrgency, number> = {
  OUT_OF_STOCK: 0,
  CRITICAL: 1,
  WARNING: 2,
  HEALTHY: 3,
  NO_TREND: 4,
};

/**
 * Computes item-level predictive reorder insights and days-until-stockout runway
 * from historical stock movement trends (ISSUE & negative ADJUSTMENT velocities).
 * Pure function: never mutates inputs.
 */
export function buildPredictiveReorderReport(
  stockItems: StockItem[],
  movementLogs: MovementLogEntry[],
  options: PredictiveReorderOptions = {}
): PredictiveReorderReport {
  const safeStock = Array.isArray(stockItems) ? stockItems : [];
  const safeLogs = Array.isArray(movementLogs) ? movementLogs : [];

  const rawLookback = options.lookbackDays === undefined ? 90 : Number(options.lookbackDays);
  const lookbackDays = Math.max(
    14,
    Math.min(365, Math.round(Number.isFinite(rawLookback) ? rawLookback : 90))
  );

  const rawLead = options.leadTimeDays === undefined ? 7 : Number(options.leadTimeDays);
  const leadTimeDays = Math.max(
    1,
    Math.min(60, Math.round(Number.isFinite(rawLead) ? rawLead : 7))
  );

  const referenceDateIso = resolveReferenceDateIso(options.referenceDate);
  const windowStartIso = addDaysToIsoDate(referenceDateIso, -(lookbackDays - 1));
  const recentHalfDays = Math.max(1, Math.floor(lookbackDays / 2));
  const priorHalfDays = Math.max(1, lookbackDays - recentHalfDays);
  const recentStartIso = addDaysToIsoDate(referenceDateIso, -(recentHalfDays - 1));

  const accumulators = new Map<string, ItemMovementAccumulator>();

  for (const log of safeLogs) {
    if (!log?.ItemID) continue;
    const rawQty = Number(log.Qty);
    if (!Number.isFinite(rawQty) || rawQty === 0) continue;

    const dateIso = extractIsoDate(log.Timestamp);
    if (!dateIso || dateIso < windowStartIso || dateIso > referenceDateIso) {
      continue;
    }

    let outboundQty = 0;
    let inboundQty = 0;

    if (log.Type === 'ISSUE') {
      outboundQty = Math.abs(rawQty);
    } else if (log.Type === 'DELIVERY') {
      inboundQty = Math.abs(rawQty);
    } else if (log.Type === 'ADJUSTMENT') {
      if (rawQty < 0) outboundQty = Math.abs(rawQty);
      else inboundQty = rawQty;
    }

    if (outboundQty === 0 && inboundQty === 0) continue;

    let acc = accumulators.get(log.ItemID);
    if (!acc) {
      acc = {
        priorOutbound: 0,
        recentOutbound: 0,
        totalOutbound: 0,
        totalInbound: 0,
        outboundCount: 0,
        lastOutboundDateIso: null,
        lastInboundDateIso: null,
      };
      accumulators.set(log.ItemID, acc);
    }

    if (outboundQty > 0) {
      acc.totalOutbound += outboundQty;
      acc.outboundCount += 1;
      if (dateIso >= recentStartIso) {
        acc.recentOutbound += outboundQty;
      } else {
        acc.priorOutbound += outboundQty;
      }
      if (!acc.lastOutboundDateIso || dateIso > acc.lastOutboundDateIso) {
        acc.lastOutboundDateIso = dateIso;
      }
    }

    if (inboundQty > 0) {
      acc.totalInbound += inboundQty;
      if (!acc.lastInboundDateIso || dateIso > acc.lastInboundDateIso) {
        acc.lastInboundDateIso = dateIso;
      }
    }
  }

  const exchangeRate = getExchangeRate();
  const analyzedItems: PredictiveReorderItem[] = [];

  for (const item of safeStock) {
    if (!item?.ItemID) continue;

    const currentQty = Math.max(0, Number.isFinite(Number(item.Qty)) ? Number(item.Qty) : 0);
    const parsedReorder = Number(item.ReorderLevel);
    const reorderLevel =
      Number.isFinite(parsedReorder) && parsedReorder >= 0 ? parsedReorder : 10;

    const acc = accumulators.get(item.ItemID);
    const totalOutbound = acc?.totalOutbound ?? 0;
    const totalInbound = acc?.totalInbound ?? 0;
    const outboundCount = acc?.outboundCount ?? 0;

    const overallDailyBurn = totalOutbound / lookbackDays;
    const baselineDailyBurn = (acc?.priorOutbound ?? 0) / priorHalfDays;
    const recentDailyBurn = (acc?.recentOutbound ?? 0) / recentHalfDays;

    let projectedDailyBurn = 0;
    let trendChangePct: number | null = null;
    let trendDirection: ConsumptionTrendDirection = 'NO_MOVEMENT';

    if (totalOutbound > 0) {
      if (baselineDailyBurn > 0 && recentDailyBurn > 0) {
        projectedDailyBurn =
          RECENT_WEIGHT * recentDailyBurn + BASELINE_WEIGHT * baselineDailyBurn;
        trendChangePct = roundTo(
          ((recentDailyBurn - baselineDailyBurn) / baselineDailyBurn) * 100,
          1
        );
        if (trendChangePct >= 15) trendDirection = 'ACCELERATING';
        else if (trendChangePct <= -15) trendDirection = 'EASING';
        else trendDirection = 'STEADY';
      } else if (baselineDailyBurn === 0 && recentDailyBurn > 0) {
        // Recent emergence of demand: blend recent half velocity with full-window rate
        projectedDailyBurn =
          RECENT_WEIGHT * recentDailyBurn + BASELINE_WEIGHT * overallDailyBurn;
        trendChangePct = null;
        trendDirection = 'ACCELERATING';
      } else {
        // Prior half had outbound movement, recent half had 0: decay conservatively
        projectedDailyBurn = BASELINE_WEIGHT * baselineDailyBurn;
        trendChangePct = -100;
        trendDirection = 'EASING';
      }
    }

    let exactDaysUntilStockout: number | null = null;
    let daysUntilStockout: number | null = null;
    let daysUntilSafetyBreach: number | null = null;
    let estimatedStockoutDateIso: string | null = null;

    if (currentQty <= 0) {
      exactDaysUntilStockout = 0;
      daysUntilStockout = 0;
      daysUntilSafetyBreach = 0;
      estimatedStockoutDateIso = referenceDateIso;
    } else if (projectedDailyBurn > 0) {
      exactDaysUntilStockout = roundTo(currentQty / projectedDailyBurn, 1);
      daysUntilStockout = Math.max(0, Math.floor(currentQty / projectedDailyBurn + 1e-9));
      estimatedStockoutDateIso = addDaysToIsoDate(referenceDateIso, daysUntilStockout);

      if (currentQty <= reorderLevel) {
        daysUntilSafetyBreach = 0;
      } else {
        daysUntilSafetyBreach = Math.max(
          0,
          Math.floor((currentQty - reorderLevel) / projectedDailyBurn + 1e-9)
        );
      }
    } else if (currentQty <= reorderLevel) {
      daysUntilSafetyBreach = 0;
    }

    let urgency: ReorderRunwayUrgency;
    const criticalThresholdDays = Math.max(leadTimeDays, 7);
    const warningThresholdDays = leadTimeDays + 14;

    if (currentQty <= 0) {
      urgency = 'OUT_OF_STOCK';
    } else if (
      currentQty <= reorderLevel ||
      (daysUntilStockout !== null && daysUntilStockout <= criticalThresholdDays)
    ) {
      urgency = 'CRITICAL';
    } else if (daysUntilStockout !== null && daysUntilStockout <= warningThresholdDays) {
      urgency = 'WARNING';
    } else if (daysUntilStockout === null) {
      urgency = 'NO_TREND';
    } else {
      urgency = 'HEALTHY';
    }

    let orderByDateIso: string | null = null;
    if (urgency === 'OUT_OF_STOCK' || currentQty <= reorderLevel) {
      orderByDateIso = referenceDateIso;
    } else if (daysUntilStockout !== null) {
      const orderOffsetDays = Math.max(0, daysUntilStockout - leadTimeDays);
      orderByDateIso = addDaysToIsoDate(referenceDateIso, orderOffsetDays);
    }

    let suggestedReorderQty = 0;
    const targetDemandUnits = Math.ceil(projectedDailyBurn * (30 + leadTimeDays));
    const targetBufferUnits = Math.max(reorderLevel * 2, targetDemandUnits + reorderLevel);

    if (urgency === 'OUT_OF_STOCK' || urgency === 'CRITICAL' || urgency === 'WARNING') {
      suggestedReorderQty = Math.max(
        reorderLevel,
        Math.ceil(targetBufferUnits - currentQty),
        1
      );
    } else if (urgency === 'HEALTHY' && daysUntilStockout !== null && daysUntilStockout <= 45) {
      suggestedReorderQty = Math.max(0, Math.ceil(targetBufferUnits - currentQty));
    }

    const unitPrice = Number(item.UnitPrice) > 0 ? Number(item.UnitPrice) : 0;
    const itemCurrency: CurrencyCode = item.Currency === 'ZWG' ? 'ZWG' : 'USD';
    const rawReorderCost = suggestedReorderQty * unitPrice;
    const estimatedReorderCostUsd =
      itemCurrency === 'USD'
        ? roundTo(rawReorderCost, 2)
        : exchangeRate > 0
        ? roundTo(rawReorderCost / exchangeRate, 2)
        : 0;
    const estimatedReorderCostZwg =
      itemCurrency === 'ZWG'
        ? roundTo(rawReorderCost, 2)
        : roundTo(rawReorderCost * exchangeRate, 2);

    const unit = item.Unit || 'Units';
    let reasonSummary = '';
    if (urgency === 'OUT_OF_STOCK') {
      reasonSummary =
        projectedDailyBurn > 0
          ? `Zero units remaining at ${roundTo(projectedDailyBurn, 2)} ${unit}/day trend burn.`
          : 'Zero units remaining on hand.';
    } else if (urgency === 'NO_TREND') {
      reasonSummary = `No outbound movements recorded in the last ${lookbackDays} days.`;
    } else if (currentQty <= reorderLevel) {
      reasonSummary =
        daysUntilStockout !== null
          ? `At or below safety minimum (${reorderLevel} ${unit}); approx. ${daysUntilStockout}d until stockout.`
          : `At or below safety minimum (${reorderLevel} ${unit}) with no recent issues.`;
    } else if (daysUntilStockout !== null) {
      const trendClause =
        trendDirection === 'ACCELERATING'
          ? 'consumption accelerating'
          : trendDirection === 'EASING'
          ? 'consumption easing'
          : 'steady burn';
      reasonSummary = `${roundTo(projectedDailyBurn, 2)} ${unit}/day (${trendClause}) — estimated ${daysUntilStockout}d remaining.`;
    }

    analyzedItems.push({
      item,
      itemID: item.ItemID,
      itemName: item.ItemName,
      category: item.Category || 'General',
      unit,
      currentQty,
      reorderLevel,
      outboundUnitsInWindow: roundTo(totalOutbound, 2),
      inboundUnitsInWindow: roundTo(totalInbound, 2),
      outboundTransactionCount: outboundCount,
      overallDailyBurn: roundTo(overallDailyBurn, 2),
      baselineDailyBurn: roundTo(baselineDailyBurn, 2),
      recentDailyBurn: roundTo(recentDailyBurn, 2),
      projectedDailyBurn: roundTo(projectedDailyBurn, 2),
      trendChangePct,
      trendDirection,
      daysUntilStockout,
      exactDaysUntilStockout,
      daysUntilSafetyBreach,
      estimatedStockoutDateIso,
      orderByDateIso,
      suggestedReorderQty,
      estimatedReorderCostUsd,
      estimatedReorderCostZwg,
      urgency,
      lastOutboundDateIso: acc?.lastOutboundDateIso ?? null,
      lastInboundDateIso: acc?.lastInboundDateIso ?? null,
      reasonSummary,
    });
  }

  analyzedItems.sort((a, b) => {
    const urgDiff = URGENCY_ORDER[a.urgency] - URGENCY_ORDER[b.urgency];
    if (urgDiff !== 0) return urgDiff;

    const aDays = a.daysUntilStockout ?? Number.POSITIVE_INFINITY;
    const bDays = b.daysUntilStockout ?? Number.POSITIVE_INFINITY;
    if (aDays !== bDays) return aDays - bDays;

    return b.projectedDailyBurn - a.projectedDailyBurn;
  });

  const outOfStockCount = analyzedItems.filter((i) => i.urgency === 'OUT_OF_STOCK').length;
  const criticalCount = analyzedItems.filter((i) => i.urgency === 'CRITICAL').length;
  const warningCount = analyzedItems.filter((i) => i.urgency === 'WARNING').length;
  const healthyCount = analyzedItems.filter((i) => i.urgency === 'HEALTHY').length;
  const noTrendCount = analyzedItems.filter((i) => i.urgency === 'NO_TREND').length;
  const acceleratingCount = analyzedItems.filter(
    (i) => i.trendDirection === 'ACCELERATING'
  ).length;

  const totalSuggestedUnits = analyzedItems.reduce(
    (sum, i) => sum + i.suggestedReorderQty,
    0
  );
  const totalSuggestedCostUsd = roundTo(
    analyzedItems.reduce((sum, i) => sum + i.estimatedReorderCostUsd, 0),
    2
  );
  const totalSuggestedCostZwg = roundTo(
    analyzedItems.reduce((sum, i) => sum + i.estimatedReorderCostZwg, 2),
    2
  );

  const soonestRunoutItem =
    analyzedItems.find((i) => i.daysUntilStockout !== null && i.currentQty > 0) ||
    analyzedItems.find((i) => i.urgency === 'OUT_OF_STOCK') ||
    null;

  return {
    referenceDateIso,
    lookbackDays,
    leadTimeDays,
    outOfStockCount,
    criticalCount,
    warningCount,
    healthyCount,
    noTrendCount,
    acceleratingCount,
    totalSuggestedUnits,
    totalSuggestedCostUsd,
    totalSuggestedCostZwg,
    soonestRunoutItem,
    items: analyzedItems,
  };
}
