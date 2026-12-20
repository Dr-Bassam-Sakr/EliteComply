import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Smartphone,
  Zap,
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { parseScheduleHoursInput } from '../../../services/bridgeFeedService';

function formatShortTimestamp(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function BridgeAutoFetchPanel() {
  const {
    lang,
    cloudUser,
    bridgeConfig,
    bridgeFeeds,
    bridgeSyncing,
    bridgeError,
    syncBridgeFeedsNow,
    triggerBridgeFetchNow,
    updateBridgeSchedule,
  } = useApp();

  const [hoursInput, setHoursInput] = useState<string>('0, 6, 12, 18');
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [requestingFetch, setRequestingFetch] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (bridgeConfig?.scheduleHours?.length) {
      setHoursInput(bridgeConfig.scheduleHours.join(', '));
    }
  }, [bridgeConfig?.scheduleHours]);

  if (!cloudUser) return null;

  const latestFeed = bridgeFeeds[0] || null;
  const isEnabled = bridgeConfig ? bridgeConfig.enabled : true;
  const status = bridgeConfig?.lastStatus || (latestFeed ? 'ready' : 'idle');

  const handleSaveSchedule = async () => {
    setLocalError(null);
    const parsed = parseScheduleHoursInput(hoursInput);
    if (parsed.length === 0) {
      setLocalError(
        lang === 'ar'
          ? 'أدخل ساعات صالحة بين 0 و 23 (مثال: 0, 6, 12, 18)'
          : 'Enter valid Cairo hours between 0 and 23 (e.g. 0, 6, 12, 18)'
      );
      return;
    }
    setSavingSchedule(true);
    try {
      await updateBridgeSchedule(parsed, isEnabled);
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleToggleEnabled = async () => {
    const parsed = parseScheduleHoursInput(hoursInput);
    const hours = parsed.length > 0 ? parsed : bridgeConfig?.scheduleHours || [0, 6, 12, 18];
    setSavingSchedule(true);
    try {
      await updateBridgeSchedule(hours, !isEnabled);
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleFetchNow = async () => {
    setRequestingFetch(true);
    try {
      await triggerBridgeFetchNow();
    } finally {
      setRequestingFetch(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#0D7377]/10 text-[#0D7377] flex items-center justify-center shrink-0">
            <Smartphone className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-semibold text-slate-900">
                {lang === 'ar'
                  ? 'جسر السحب التلقائي للإشغال (كل 6 ساعات)'
                  : 'Android Auto-Fetch Occupancy Bridge'}
              </h3>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium ${
                  status === 'failed'
                    ? 'bg-rose-50 text-rose-700 border border-rose-200'
                    : !isEnabled
                    ? 'bg-amber-50 text-amber-700 border border-amber-200'
                    : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                }`}
              >
                {status === 'failed' ? (
                  <AlertCircle className="w-3 h-3" />
                ) : (
                  <CheckCircle2 className="w-3 h-3" />
                )}
                <span>{!isEnabled ? 'paused' : status}</span>
              </span>
            </div>
            <div className="text-[11px] text-slate-500 flex items-center gap-3 flex-wrap mt-0.5">
              <span>
                {lang === 'ar' ? 'آخر سحب:' : 'Last fetch:'}{' '}
                <strong className="font-mono-data text-slate-700">
                  {formatShortTimestamp(bridgeConfig?.lastFetchAt || latestFeed?.fetchedAt)}
                </strong>
              </span>
              {latestFeed && (
                <span>
                  {lang === 'ar' ? 'أحدث ملف:' : 'Latest sheet:'}{' '}
                  <strong className="font-mono-data text-slate-700">
                    {latestFeed.cairoDate} ({latestFeed.slotLabel}) · {latestFeed.rowCount}{' '}
                    {lang === 'ar' ? 'صف' : 'rows'}
                  </strong>
                </span>
              )}
              {!latestFeed && (
                <span>
                  {lang === 'ar'
                    ? 'لم يتم استلام ملفات من الجسر بعد'
                    : 'No auto-fetched sheets received yet'}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <button
            type="button"
            onClick={() => void syncBridgeFeedsNow(true)}
            disabled={bridgeSyncing}
            className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-white bg-[#0D7377] hover:bg-[#0A5C60] rounded-lg disabled:opacity-60 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${bridgeSyncing ? 'animate-spin' : ''}`} />
            <span>
              {bridgeSyncing
                ? lang === 'ar'
                  ? 'جاري التحديث...'
                  : 'Syncing...'
                : lang === 'ar'
                ? 'تحديث اللوحة الآن'
                : 'Sync Dashboard Now'}
            </span>
          </button>

          {bridgeConfig && (
            <button
              type="button"
              onClick={() => void handleFetchNow()}
              disabled={requestingFetch}
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg disabled:opacity-60 transition"
            >
              <Zap className="w-3.5 h-3.5 text-amber-600" />
              <span>
                {requestingFetch
                  ? lang === 'ar'
                    ? 'جاري الإرسال...'
                    : 'Requesting...'
                  : lang === 'ar'
                  ? 'سحب فوري من الجسر'
                  : 'Fetch Now (Android)'}
              </span>
            </button>
          )}
        </div>
      </div>

      {bridgeConfig && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-2 border-t border-slate-100">
          <div className="flex items-center gap-1.5 text-xs text-slate-600 shrink-0">
            <Clock className="w-3.5 h-3.5 text-slate-400" />
            <span>
              {lang === 'ar' ? 'ساعات السحب (توقيت القاهرة):' : 'Cairo Schedule Hours:'}
            </span>
          </div>
          <input
            type="text"
            value={hoursInput}
            onChange={(e) => setHoursInput(e.target.value)}
            placeholder="0, 6, 12, 18"
            className="h-8 px-2.5 text-xs font-mono-data rounded-md border border-slate-200 bg-slate-50 text-slate-800 w-full sm:w-44 focus:outline-none focus:ring-1 focus:ring-[#0D7377]"
          />
          <button
            type="button"
            onClick={() => void handleSaveSchedule()}
            disabled={savingSchedule}
            className="h-8 px-3 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-md disabled:opacity-60 transition"
          >
            {lang === 'ar' ? 'حفظ الجدول' : 'Save Hours'}
          </button>
          <button
            type="button"
            onClick={() => void handleToggleEnabled()}
            disabled={savingSchedule}
            className="inline-flex items-center justify-center gap-1 h-8 px-3 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-md disabled:opacity-60 transition"
          >
            {isEnabled ? (
              <>
                <PauseCircle className="w-3.5 h-3.5 text-amber-600" />
                <span>{lang === 'ar' ? 'إيقاف مؤقت' : 'Pause'}</span>
              </>
            ) : (
              <>
                <PlayCircle className="w-3.5 h-3.5 text-emerald-600" />
                <span>{lang === 'ar' ? 'استئناف' : 'Resume'}</span>
              </>
            )}
          </button>
        </div>
      )}

      {(bridgeError || localError || bridgeConfig?.lastError) && (
        <div className="text-xs px-3 py-2 rounded-md bg-rose-50 border border-rose-200 text-rose-700">
          {localError || bridgeError || `Bridge error: ${bridgeConfig?.lastError}`}
        </div>
      )}
    </div>
  );
}
