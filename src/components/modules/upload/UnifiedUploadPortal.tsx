import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import {
  BedOccupancyRecord,
  DischargeRecord,
  DrgRecord,
  HospitalImportBatch,
  HospitalReportType,
  UploadCadence,
} from '../../../types/models';
import { REFERENCE_TODAY } from '../../../utils/analytics';
import {
  autoMapHospitalColumns,
  detectSnapshotDateFromTable,
  downloadHospitalReportTemplate,
  extractTableFromMatrix,
  readHospitalWorkbook,
  validateAndBuildHospitalRecords,
} from '../../../utils/hospitalImportEngine';

export interface ProcessedFileResult {
  fileName: string;
  ok: boolean;
  reportType?: HospitalReportType;
  snapshotDate?: string;
  headerRowNumber?: number;
  dimensionRepaired?: boolean;
  totalRows?: number;
  coreInpatientCount?: number;
  excludedCount?: number;
  sanitizedNaCount?: number;
  errorMessage?: string;
  row3ColumnsFound?: string[];
}

interface UnifiedUploadPortalProps {
  portalRef?: React.RefObject<HTMLDivElement | null>;
  onFilesImported: (summary: {
    importedTypes: HospitalReportType[];
    latestBedDate?: string;
  }) => void;
}

export function UnifiedUploadPortal({
  portalRef,
  onFilesImported,
}: UnifiedUploadPortalProps) {
  const { lang, t, saveHospitalImportBatches } = useApp();
  const di = t.dataImport;

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [results, setResults] = useState<ProcessedFileResult[]>([]);

  const processFileList = async (files: FileList | File[]) => {
    const fileArray = Array.from(files).filter((f) =>
      /\.(xlsx|xls|csv)$/i.test(f.name)
    );
    if (fileArray.length === 0) {
      setResults([
        {
          fileName: 'Selected files',
          ok: false,
          errorMessage:
            lang === 'ar'
              ? 'يرجى رفع ملفات Excel (.xlsx / .xls) أو CSV (.csv) فقط.'
              : 'Please upload valid Excel (.xlsx, .xls) or CSV (.csv) hospital export files.',
        },
      ]);
      return;
    }

    setIsProcessing(true);
    const nextResults: ProcessedFileResult[] = [];
    const payloadsToCommit: Array<{
      batch: HospitalImportBatch;
      bedOccupancyRecords: BedOccupancyRecord[];
      dischargeRecords: DischargeRecord[];
      drgRecords: DrgRecord[];
    }> = [];

    const baseTs = Date.now();
    const importedTypes: HospitalReportType[] = [];
    let latestBedDate: string | undefined;

    for (let idx = 0; idx < fileArray.length; idx++) {
      const file = fileArray[idx];
      try {
        const raw = await readHospitalWorkbook(file);
        if (raw.unrecognizedColumns) {
          nextResults.push({
            fileName: file.name,
            ok: false,
            headerRowNumber: raw.detectedHeaderRow,
            errorMessage:
              lang === 'ar'
                ? 'تعذّر التعرف التلقائي على نوع التقرير من عناوين الصف 3.'
                : 'Unrecognized hospital report columns on Row 3. Verify this is a Bed Occupancy, Discharge, or DRG export.',
            row3ColumnsFound: raw.row3ColumnsFound,
          });
          continue;
        }

        const reportType = raw.detectedReportType;
        const headerRow = raw.detectedHeaderRow || 3;
        const extracted = extractTableFromMatrix(raw.matrix, headerRow);
        const mapping = autoMapHospitalColumns(extracted.headers, reportType);
        const detectedDate = detectSnapshotDateFromTable(
          raw,
          extracted,
          mapping,
          REFERENCE_TODAY
        );
        const cadence: UploadCadence =
          reportType === 'bed_occupancy'
            ? 'daily'
            : reportType === 'discharge'
            ? 'weekly'
            : 'periodic';

        const batchId = `batch-${reportType}-${baseTs}-${idx}`;
        const finalized = validateAndBuildHospitalRecords(
          reportType,
          extracted,
          mapping,
          batchId,
          detectedDate
        );

        const batch: HospitalImportBatch = {
          id: batchId,
          fileName: raw.fileName,
          sheetName: raw.sheetName,
          reportType,
          uploadCadence: cadence,
          uploadedAt: new Date().toISOString().slice(0, 19),
          reportingPeriodStart: detectedDate,
          reportingPeriodEnd: detectedDate,
          headerRowNumber: headerRow,
          ignoredTitleRowCount: extracted.ignoredTitleRows.length,
          totalRows: finalized.totalRows,
          validRows: finalized.validRows,
          errorRowCount: finalized.errorRowCount,
          inpatientCount: finalized.inpatientCount,
          homeCareCount: finalized.homeCareCount,
          excludedNonInpatientCount: finalized.excludedNonInpatientCount,
          exclusionBreakdown: finalized.exclusionBreakdown,
          sanitizedNaCount: finalized.sanitizedNaCount,
          rowSignature: finalized.rowSignature,
          isDuplicateWarning: false,
          overlapsBatchIds: [],
          isDemoData: false,
          issues: finalized.issues,
        };

        payloadsToCommit.push({
          batch,
          bedOccupancyRecords: finalized.bedOccupancyRecords,
          dischargeRecords: finalized.dischargeRecords,
          drgRecords: finalized.drgRecords,
        });

        importedTypes.push(reportType);
        if (reportType === 'bed_occupancy') {
          if (!latestBedDate || detectedDate > latestBedDate) {
            latestBedDate = detectedDate;
          }
        }

        nextResults.push({
          fileName: file.name,
          ok: true,
          reportType,
          snapshotDate: detectedDate,
          headerRowNumber: headerRow,
          dimensionRepaired: raw.dimensionRepaired,
          totalRows: finalized.totalRows,
          coreInpatientCount: finalized.inpatientCount,
          excludedCount: finalized.homeCareCount + finalized.excludedNonInpatientCount,
          sanitizedNaCount: finalized.sanitizedNaCount,
        });
      } catch (err) {
        nextResults.push({
          fileName: file.name,
          ok: false,
          errorMessage:
            err instanceof Error
              ? err.message
              : 'Unable to parse the uploaded Excel/CSV file.',
        });
      }
    }

    if (payloadsToCommit.length > 0) {
      saveHospitalImportBatches(payloadsToCommit);
      onFilesImported({ importedTypes, latestBedDate });
    }

    setResults(nextResults);
    setIsProcessing(false);
  };

  const handleInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      await processFileList(files);
    }
    e.target.value = '';
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await processFileList(e.dataTransfer.files);
    }
  };

  const reportTypeLabel = (rt?: HospitalReportType) => {
    if (!rt) return '—';
    return di.reportTypes[rt];
  };

  return (
    <div
      ref={portalRef}
      className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-[#0B1F3A]">
            {lang === 'ar' ? 'رفع ملف إشغال الأسرّة اليومي' : 'Upload Daily Bed Occupancy Sheet'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {lang === 'ar'
              ? 'ارفع ملف Excel أو CSV ليوم واحد أو عدة أيام معاً. يُحفظ كل يوم بتاريخه تلقائياً.'
              : 'Upload one or multiple Excel / CSV files at once. Each day is saved separately by date.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => downloadHospitalReportTemplate('bed_occupancy')}
          className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-[#0D7377] transition-colors whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{lang === 'ar' ? 'تحميل القالب' : 'Download Template'}</span>
        </button>
      </div>

      {/* Single Drag-and-Drop Multi-Day Dropzone */}
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`border-2 border-dashed rounded-lg px-6 py-7 text-center transition-colors ${
          isDragging
            ? 'border-[#0D7377] bg-teal-50/70'
            : 'border-slate-300 bg-slate-50/60 hover:border-[#0D7377]/70'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".xlsx,.xls,.csv"
          onChange={handleInputChange}
          className="hidden"
        />

        <div className="flex flex-col items-center justify-center gap-2.5">
          <div className="w-10 h-10 rounded-md bg-[#0B1F3A] text-white flex items-center justify-center">
            <FileSpreadsheet className="w-5 h-5" />
          </div>

          <div className="space-y-1">
            <div className="text-sm font-medium text-[#0B1F3A]">
              {isProcessing
                ? lang === 'ar'
                  ? 'جارٍ قراءة الملفات...'
                  : 'Reading files...'
                : lang === 'ar'
                ? 'اسحب وأفلت ملف إشغال الأسرّة هنا (.xlsx / .csv)'
                : 'Drag & drop your Bed Occupancy file here (.xlsx, .xls, .csv)'}
            </div>
            <div className="text-xs text-slate-500">
              {lang === 'ar'
                ? 'يمكنك اختيار ملف واحد أو عدة ملفات لأيام مختلفة دفعة واحدة'
                : 'Select one file or multiple dated files at the same time'}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 h-9 px-4 text-xs font-medium text-white bg-[#0D7377] hover:bg-[#0A5C60] disabled:opacity-60 rounded-md transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>
                {lang === 'ar' ? 'اختيار الملفات' : 'Choose Excel / CSV Files'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Per-File Ingestion Results & Error Banners */}
      {results.length > 0 && (
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-medium text-[#0B1F3A]">
              {lang === 'ar'
                ? `نتائج الرفع الأخيرة (${results.length} ملف)`
                : `Latest Upload Summary (${results.length} file${results.length === 1 ? '' : 's'})`}
            </span>
            <button
              type="button"
              onClick={() => setResults([])}
              className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-800"
            >
              <X className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'إخفاء' : 'Dismiss'}</span>
            </button>
          </div>

          <div className="space-y-2">
            {results.map((res, idx) =>
              res.ok ? (
                <div
                  key={`${res.fileName}-${idx}`}
                  className="border border-emerald-200 bg-emerald-50/70 rounded-md px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span className="font-semibold text-emerald-950 truncate">
                      {res.fileName}
                    </span>
                    <span className="text-emerald-800">·</span>
                    <span className="font-medium text-[#0B1F3A] whitespace-nowrap">
                      {reportTypeLabel(res.reportType)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 font-mono-data text-[11px] text-emerald-900">
                    <span>{res.snapshotDate}</span>
                    <span>·</span>
                    <span>
                      {res.coreInpatientCount} {lang === 'ar' ? 'منوّم' : 'inpatients'}
                    </span>
                    {(res.excludedCount || 0) > 0 && (
                      <>
                        <span>·</span>
                        <span>
                          {res.excludedCount} {lang === 'ar' ? 'مستبعد' : 'excluded'}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              ) : (
                <div
                  key={`${res.fileName}-${idx}`}
                  className="border border-red-300 bg-red-50 rounded-md px-3.5 py-3 text-xs space-y-2"
                >
                  <div className="flex items-start gap-2 text-red-950">
                    <XCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold">{res.fileName}</div>
                      <div className="text-red-800 mt-0.5">{res.errorMessage}</div>
                    </div>
                  </div>
                  {res.row3ColumnsFound && res.row3ColumnsFound.length > 0 && (
                    <div className="bg-white border border-red-200 rounded p-2.5 text-[11px] text-red-950">
                      <div className="font-semibold flex items-center gap-1.5 mb-1">
                        <AlertTriangle className="w-3.5 h-3.5 text-red-700" />
                        <span>
                          {lang === 'ar'
                            ? `الأعمدة المكتشفة في الصف 3 (${res.row3ColumnsFound.length}):`
                            : `Exact Column Names Found on Row 3 (${res.row3ColumnsFound.length}):`}
                        </span>
                      </div>
                      <div className="font-mono-data text-slate-800 break-words">
                        {res.row3ColumnsFound.join(' · ')}
                      </div>
                    </div>
                  )}
                </div>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
}
