import React, { useState } from 'react';
import { Download, Plus, RotateCcw, Upload } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { pickLang } from '../../i18n/translations';
import {
  ApplicabilityRule,
  CompositeWeights,
  RequirementCategory,
} from '../../types/models';
import { downloadImportTemplate } from '../../utils/excelUtils';
import { downloadHospitalReportTemplate } from '../../utils/hospitalImportEngine';
import { PageHeader, SectionCard } from '../ui/CommonUI';

type SettingsTab =
  | 'hospital'
  | 'departments'
  | 'physicians'
  | 'requirements'
  | 'targets'
  | 'periods'
  | 'templates';

export function SettingsModule() {
  const {
    state,
    vteStartRule,
    setVteStartRule,
    lang,
    t,
    setLanguage,
    updateHospitalInfo,
    updateTargets,
    upsertDepartment,
    toggleDepartmentActive,
    upsertWard,
    upsertPhysician,
    upsertRequirement,
    toggleRequirementActive,
    addAuditPeriod,
    toggleAuditPeriodStatus,
    resetAllData,
    setActiveNav,
  } = useApp();

  const [tab, setTab] = useState<SettingsTab>('hospital');
  const [confirmReset, setConfirmReset] = useState(false);

  // Hospital Form
  const [hospitalDraft, setHospitalDraft] = useState(state.hospital);
  // Targets Form
  const [targetsDraft, setTargetsDraft] = useState(state.targets);

  // Add Department state
  const [deptNameEn, setDeptNameEn] = useState('');
  const [deptNameAr, setDeptNameAr] = useState('');
  const [deptCode, setDeptCode] = useState('');
  const [deptSpecEn, setDeptSpecEn] = useState('');
  const [deptSurgical, setDeptSurgical] = useState(false);

  // Add Ward state
  const [wardNameEn, setWardNameEn] = useState('');
  const [wardNameAr, setWardNameAr] = useState('');
  const [wardCode, setWardCode] = useState('');
  const [wardDeptId, setWardDeptId] = useState(state.departments[0]?.id || 'dept-gm');
  const [wardBeds, setWardBeds] = useState(20);

  // Add Physician state
  const [phyNameEn, setPhyNameEn] = useState('');
  const [phyNameAr, setPhyNameAr] = useState('');
  const [phyCode, setPhyCode] = useState('');
  const [phySpecEn, setPhySpecEn] = useState('');
  const [phyDeptId, setPhyDeptId] = useState(state.departments[0]?.id || 'dept-gm');

  // Add Requirement state
  const [reqNameEn, setReqNameEn] = useState('');
  const [reqNameAr, setReqNameAr] = useState('');
  const [reqCode, setReqCode] = useState('');
  const [reqCategory, setReqCategory] = useState<RequirementCategory>('clinical');
  const [reqRule, setReqRule] = useState<ApplicabilityRule>('all');
  const [reqSla, setReqSla] = useState(24);

  // Add Period state
  const [perCode, setPerCode] = useState('2027-01');
  const [perLabelEn, setPerLabelEn] = useState('January 2027');
  const [perLabelAr, setPerLabelAr] = useState('يناير 2027');

  const tabs: Array<{ id: SettingsTab; label: string }> = [
    { id: 'hospital', label: t.settings.tabHospital },
    { id: 'departments', label: t.settings.tabDepartments },
    { id: 'physicians', label: t.settings.tabPhysicians },
    { id: 'requirements', label: t.settings.tabRequirements },
    { id: 'targets', label: t.settings.tabTargets },
    { id: 'periods', label: t.settings.tabPeriods },
    { id: 'templates', label: t.settings.tabTemplates },
  ];

  const handleWeightChange = (key: keyof CompositeWeights, val: number) => {
    setTargetsDraft({
      ...targetsDraft,
      compositeWeights: {
        ...targetsDraft.compositeWeights,
        [key]: Math.max(0, Math.min(100, val)),
      },
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader title={t.settings.title} subtitle={t.settings.subtitle} />

      {/* Tab Bar */}
      <div className="flex flex-wrap gap-1 border-b border-slate-200/80">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`px-3.5 py-2.5 text-xs border-b-2 -mb-px transition-colors whitespace-nowrap ${
              tab === item.id
                ? 'border-[#0D7377] text-slate-900 font-semibold'
                : 'border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300 font-medium'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* TAB 1: Hospital & Language */}
      {tab === 'hospital' && (
        <SectionCard title={t.settings.tabHospital}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateHospitalInfo(hospitalDraft);
            }}
            className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs"
          >
            <div>
              <label className="block font-medium text-slate-600 mb-1">
                {t.settings.hospitalNameEn}
              </label>
              <input
                type="text"
                value={hospitalDraft.nameEn}
                onChange={(e) => setHospitalDraft({ ...hospitalDraft, nameEn: e.target.value })}
                className="w-full h-9 px-3 border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-600 mb-1">
                {t.settings.hospitalNameAr}
              </label>
              <input
                type="text"
                dir="rtl"
                value={hospitalDraft.nameAr}
                onChange={(e) => setHospitalDraft({ ...hospitalDraft, nameAr: e.target.value })}
                className="w-full h-9 px-3 border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-600 mb-1">
                {t.settings.hospitalCode}
              </label>
              <input
                type="text"
                value={hospitalDraft.code}
                onChange={(e) => setHospitalDraft({ ...hospitalDraft, code: e.target.value })}
                className="w-full h-9 px-3 font-mono-data border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-600 mb-1">
                {t.settings.bedCapacity}
              </label>
              <input
                type="number"
                value={hospitalDraft.bedCapacity}
                onChange={(e) =>
                  setHospitalDraft({ ...hospitalDraft, bedCapacity: Number(e.target.value) || 0 })
                }
                className="w-full h-9 px-3 font-mono-data border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-600 mb-1">
                {t.settings.accreditation}
              </label>
              <input
                type="text"
                value={hospitalDraft.accreditationStandardEn}
                onChange={(e) =>
                  setHospitalDraft({ ...hospitalDraft, accreditationStandardEn: e.target.value })
                }
                className="w-full h-9 px-3 border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-600 mb-1">
                {t.settings.medicalDirector}
              </label>
              <input
                type="text"
                value={hospitalDraft.medicalDirectorEn}
                onChange={(e) =>
                  setHospitalDraft({ ...hospitalDraft, medicalDirectorEn: e.target.value })
                }
                className="w-full h-9 px-3 border border-slate-200 rounded-md"
              />
            </div>

            <div className="md:col-span-2 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <span className="font-medium text-slate-600">Interface Language / اللغة:</span>
                <button
                  type="button"
                  onClick={() => setLanguage('en')}
                  className={`h-8 px-3 rounded border text-xs ${
                    lang === 'en'
                      ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  English (LTR)
                </button>
                <button
                  type="button"
                  onClick={() => setLanguage('ar')}
                  className={`h-8 px-3 rounded border text-xs ${
                    lang === 'ar'
                      ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  العربية (RTL)
                </button>
              </div>
              <button
                type="submit"
                className="h-9 px-4 text-xs font-medium text-white bg-[#0D7377] hover:bg-[#0A5C60] rounded-md"
              >
                {t.common.save}
              </button>
            </div>
          </form>
        </SectionCard>
      )}

      {/* TAB 2: Departments & Wards */}
      {tab === 'departments' && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <SectionCard title={t.common.department}>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!deptNameEn.trim() || !deptCode.trim()) return;
                upsertDepartment({
                  id: `dept-${Date.now()}`,
                  code: deptCode.trim().toUpperCase(),
                  nameEn: deptNameEn.trim(),
                  nameAr: deptNameAr.trim() || deptNameEn.trim(),
                  specialtyEn: deptSpecEn.trim() || deptNameEn.trim(),
                  specialtyAr: deptNameAr.trim() || deptNameEn.trim(),
                  isSurgical: deptSurgical,
                  isCriticalCare: false,
                  headNameEn: 'Assigned Dept. Head',
                  headNameAr: 'رئيس القسم',
                  active: true,
                });
                setDeptNameEn('');
                setDeptNameAr('');
                setDeptCode('');
                setDeptSpecEn('');
              }}
              className="grid grid-cols-2 gap-2.5 pb-4 mb-4 border-b border-slate-200 text-xs"
            >
              <input
                type="text"
                required
                placeholder="Code (e.g. PEDS)"
                value={deptCode}
                onChange={(e) => setDeptCode(e.target.value)}
                className="h-8 px-2.5 font-mono-data border border-slate-200 rounded"
              />
              <input
                type="text"
                required
                placeholder="Name (EN)"
                value={deptNameEn}
                onChange={(e) => setDeptNameEn(e.target.value)}
                className="h-8 px-2.5 border border-slate-200 rounded"
              />
              <input
                type="text"
                dir="rtl"
                placeholder="الاسم بالعربية"
                value={deptNameAr}
                onChange={(e) => setDeptNameAr(e.target.value)}
                className="h-8 px-2.5 border border-slate-200 rounded"
              />
              <input
                type="text"
                placeholder="Specialty"
                value={deptSpecEn}
                onChange={(e) => setDeptSpecEn(e.target.value)}
                className="h-8 px-2.5 border border-slate-200 rounded"
              />
              <label className="flex items-center gap-2 text-slate-600">
                <input
                  type="checkbox"
                  checked={deptSurgical}
                  onChange={(e) => setDeptSurgical(e.target.checked)}
                />
                <span>{t.common.surgicalCase}</span>
              </label>
              <button
                type="submit"
                className="h-8 px-3 text-white bg-[#0B1F3A] rounded font-medium inline-flex items-center justify-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t.settings.addDepartment}</span>
              </button>
            </form>

            <div className="divide-y divide-slate-100 text-xs">
              {state.departments.map((d) => (
                <div key={d.id} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <span className="font-mono-data text-slate-400 me-2">{d.code}</span>
                    <span className="font-medium text-[#0B1F3A]">
                      {pickLang(lang, d.nameEn, d.nameAr)}
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={d.active}
                    onChange={() => toggleDepartmentActive(d.id)}
                    className="h-4 w-4 accent-[#0D7377]"
                  />
                </div>
              ))}
            </div>
          </SectionCard>

          <SectionCard title={t.common.ward}>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!wardNameEn.trim() || !wardCode.trim()) return;
                upsertWard({
                  id: `ward-${Date.now()}`,
                  code: wardCode.trim().toUpperCase(),
                  nameEn: wardNameEn.trim(),
                  nameAr: wardNameAr.trim() || wardNameEn.trim(),
                  departmentId: wardDeptId,
                  bedCount: wardBeds,
                  active: true,
                });
                setWardNameEn('');
                setWardNameAr('');
                setWardCode('');
              }}
              className="grid grid-cols-2 gap-2.5 pb-4 mb-4 border-b border-slate-200 text-xs"
            >
              <input
                type="text"
                required
                placeholder="Ward Code"
                value={wardCode}
                onChange={(e) => setWardCode(e.target.value)}
                className="h-8 px-2.5 font-mono-data border border-slate-200 rounded"
              />
              <input
                type="text"
                required
                placeholder="Ward Name (EN)"
                value={wardNameEn}
                onChange={(e) => setWardNameEn(e.target.value)}
                className="h-8 px-2.5 border border-slate-200 rounded"
              />
              <input
                type="text"
                dir="rtl"
                placeholder="اسم الجناح بالعربية"
                value={wardNameAr}
                onChange={(e) => setWardNameAr(e.target.value)}
                className="h-8 px-2.5 border border-slate-200 rounded"
              />
              <select
                value={wardDeptId}
                onChange={(e) => setWardDeptId(e.target.value)}
                className="h-8 px-2 border border-slate-200 rounded bg-white"
              >
                {state.departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {pickLang(lang, d.nameEn, d.nameAr)}
                  </option>
                ))}
              </select>
              <input
                type="number"
                value={wardBeds}
                onChange={(e) => setWardBeds(Number(e.target.value) || 0)}
                className="h-8 px-2.5 font-mono-data border border-slate-200 rounded"
              />
              <button
                type="submit"
                className="h-8 px-3 text-white bg-[#0B1F3A] rounded font-medium inline-flex items-center justify-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t.settings.addWard}</span>
              </button>
            </form>

            <div className="divide-y divide-slate-100 text-xs">
              {state.wards.map((w) => {
                const dept = state.departments.find((d) => d.id === w.departmentId);
                return (
                  <div key={w.id} className="py-2 flex items-center justify-between gap-2">
                    <div>
                      <span className="font-mono-data text-slate-400 me-2">{w.code}</span>
                      <span className="font-medium text-[#0B1F3A]">
                        {pickLang(lang, w.nameEn, w.nameAr)}
                      </span>
                      <span className="text-slate-400 ms-2">
                        ({dept ? pickLang(lang, dept.nameEn, dept.nameAr) : '—'})
                      </span>
                    </div>
                    <span className="font-mono-data text-slate-500">{w.bedCount} beds</span>
                  </div>
                );
              })}
            </div>
          </SectionCard>
        </div>
      )}

      {/* TAB 3: Physician Directory */}
      {tab === 'physicians' && (
        <SectionCard title={t.settings.tabPhysicians}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!phyNameEn.trim()) return;
              upsertPhysician({
                id: `phy-${Date.now()}`,
                employeeCode: phyCode.trim() || `PHY-${Math.floor(200 + Math.random() * 700)}`,
                nameEn: phyNameEn.trim(),
                nameAr: phyNameAr.trim() || phyNameEn.trim(),
                specialtyEn: phySpecEn.trim() || 'Inpatient Medicine',
                specialtyAr: phySpecEn.trim() || 'طب التنويم',
                departmentId: phyDeptId,
                titleEn: 'Consultant',
                titleAr: 'استشاري',
                active: true,
              });
              setPhyNameEn('');
              setPhyNameAr('');
              setPhyCode('');
              setPhySpecEn('');
            }}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 pb-4 mb-4 border-b border-slate-200 text-xs"
          >
            <input
              type="text"
              placeholder="Code (PHY-115)"
              value={phyCode}
              onChange={(e) => setPhyCode(e.target.value)}
              className="h-8 px-2.5 font-mono-data border border-slate-200 rounded"
            />
            <input
              type="text"
              required
              placeholder="Physician Name (EN)"
              value={phyNameEn}
              onChange={(e) => setPhyNameEn(e.target.value)}
              className="h-8 px-2.5 border border-slate-200 rounded"
            />
            <input
              type="text"
              dir="rtl"
              placeholder="اسم الطبيب بالعربية"
              value={phyNameAr}
              onChange={(e) => setPhyNameAr(e.target.value)}
              className="h-8 px-2.5 border border-slate-200 rounded"
            />
            <input
              type="text"
              placeholder="Specialty"
              value={phySpecEn}
              onChange={(e) => setPhySpecEn(e.target.value)}
              className="h-8 px-2.5 border border-slate-200 rounded"
            />
            <select
              value={phyDeptId}
              onChange={(e) => setPhyDeptId(e.target.value)}
              className="h-8 px-2 border border-slate-200 rounded bg-white"
            >
              {state.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {pickLang(lang, d.nameEn, d.nameAr)}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="h-8 px-3 text-white bg-[#0B1F3A] rounded font-medium inline-flex items-center justify-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.settings.addPhysician}</span>
            </button>
          </form>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-medium">
                  <th className="py-2 pe-3 text-start">ID</th>
                  <th className="py-2 px-2 text-start">EN</th>
                  <th className="py-2 px-2 text-start">AR</th>
                  <th className="py-2 px-2 text-start">{t.common.department}</th>
                  <th className="py-2 ps-2 text-start">{t.departmentIntel.specialty}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {state.physicians.map((p) => {
                  const d = state.departments.find((x) => x.id === p.departmentId);
                  return (
                    <tr key={p.id}>
                      <td className="py-2 pe-3 font-mono-data text-slate-500">{p.employeeCode}</td>
                      <td className="py-2 px-2 font-medium text-[#0B1F3A]">{p.nameEn}</td>
                      <td className="py-2 px-2 text-slate-700">{p.nameAr}</td>
                      <td className="py-2 px-2 text-slate-600">
                        {d ? pickLang(lang, d.nameEn, d.nameAr) : '—'}
                      </td>
                      <td className="py-2 ps-2 text-slate-500">
                        {pickLang(lang, p.specialtyEn, p.specialtyAr)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      {/* TAB 4: Audit Requirements & Applicability Rules */}
      {tab === 'requirements' && (
        <SectionCard title={t.settings.tabRequirements}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!reqNameEn.trim() || !reqCode.trim()) return;
              upsertRequirement({
                id: `req-${Date.now()}`,
                code: reqCode.trim().toUpperCase(),
                category: reqCategory,
                nameEn: reqNameEn.trim(),
                nameAr: reqNameAr.trim() || reqNameEn.trim(),
                descriptionEn: reqNameEn.trim(),
                descriptionAr: reqNameAr.trim() || reqNameEn.trim(),
                applicability: reqRule,
                slaHours: reqSla,
                active: true,
              });
              setReqNameEn('');
              setReqNameAr('');
              setReqCode('');
            }}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 pb-4 mb-4 border-b border-slate-200 text-xs"
          >
            <input
              type="text"
              required
              placeholder="Code (CLN-06)"
              value={reqCode}
              onChange={(e) => setReqCode(e.target.value)}
              className="h-8 px-2.5 font-mono-data border border-slate-200 rounded"
            />
            <input
              type="text"
              required
              placeholder="Requirement (EN)"
              value={reqNameEn}
              onChange={(e) => setReqNameEn(e.target.value)}
              className="h-8 px-2.5 border border-slate-200 rounded"
            />
            <input
              type="text"
              dir="rtl"
              placeholder="المتطلب بالعربية"
              value={reqNameAr}
              onChange={(e) => setReqNameAr(e.target.value)}
              className="h-8 px-2.5 border border-slate-200 rounded"
            />
            <select
              value={reqCategory}
              onChange={(e) => setReqCategory(e.target.value as RequirementCategory)}
              className="h-8 px-2 border border-slate-200 rounded bg-white"
            >
              {(['admission', 'clinical', 'treatment', 'surgical', 'discharge', 'administrative'] as const).map(
                (c) => (
                  <option key={c} value={c}>
                    {t.requirementCategories[c]}
                  </option>
                )
              )}
            </select>
            <select
              value={reqRule}
              onChange={(e) => setReqRule(e.target.value as ApplicabilityRule)}
              className="h-8 px-2 border border-slate-200 rounded bg-white"
            >
              {(['all', 'surgical_only', 'discharged_only', 'critical_care_only'] as const).map(
                (r) => (
                  <option key={r} value={r}>
                    {t.applicabilityRules[r]}
                  </option>
                )
              )}
            </select>
            <button
              type="submit"
              className="h-8 px-3 text-white bg-[#0B1F3A] rounded font-medium inline-flex items-center justify-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.settings.addRequirement}</span>
            </button>
          </form>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-medium">
                  <th className="py-2 pe-3 text-start">Code</th>
                  <th className="py-2 px-2 text-start">{t.audit.requirement}</th>
                  <th className="py-2 px-2 text-start">{t.audit.category}</th>
                  <th className="py-2 px-2 text-start">{t.audit.applicability}</th>
                  <th className="py-2 px-2 text-end">SLA</th>
                  <th className="py-2 ps-2 text-end">Active</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {state.requirements.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2 pe-3 font-mono-data text-slate-500">{r.code}</td>
                    <td className="py-2 px-2 font-medium text-[#0B1F3A]">
                      {pickLang(lang, r.nameEn, r.nameAr)}
                    </td>
                    <td className="py-2 px-2 text-slate-600">
                      {t.requirementCategories[r.category]}
                    </td>
                    <td className="py-2 px-2 text-slate-600">
                      {t.applicabilityRules[r.applicability]}
                    </td>
                    <td className="py-2 px-2 text-end font-mono-data text-slate-500">
                      {r.slaHours}h
                    </td>
                    <td className="py-2 ps-2 text-end">
                      <input
                        type="checkbox"
                        checked={r.active}
                        onChange={() => toggleRequirementActive(r.id)}
                        className="h-4 w-4 accent-[#0D7377]"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      {/* TAB 5: Targets & Composite Weights */}
      {tab === 'targets' && (
        <SectionCard title={t.settings.tabTargets}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateTargets({
                ...targetsDraft,
                vteStartRule: targetsDraft.vteStartRule || vteStartRule,
              });
            }}
            className="space-y-6 text-xs"
          >
            {/* VTE Assessment Date Rule Card */}
            <div className="bg-teal-50/50 border border-teal-200 rounded-lg p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[#0B1F3A]">
                    {lang === 'ar'
                      ? 'قاعدة تاريخ احتساب تقييم VTE (VTE DATA و VTE Summary)'
                      : 'VTE Assessment Date Rule (VTE DATA & VTE Summary)'}
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {lang === 'ar'
                      ? 'القاعدة الافتراضية: يُحتسب تقييم أمس (أو اليوم) إذا لم يكن المريض قد دخل في نفس يوم رفع الشيت، ويُحتسب تقييم اليوم للمرضى المدخلين اليوم (دخول حديث). أو اختر اليوم فقط لجميع المنوّمين.'
                      : 'Default rule: counts Yesterday (or Today) if the patient was NOT admitted on the upload date, and counts Today if the patient was admitted today (recent admission). Or enforce Strict Today Only for all inpatients.'}
                  </p>
                </div>
                <div className="inline-flex items-center bg-white p-0.5 rounded-md border border-teal-200 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setVteStartRule('next_day');
                      setTargetsDraft((prev) => ({ ...prev, vteStartRule: 'next_day' }));
                    }}
                    className={`px-3 py-1.5 text-xs rounded transition-colors whitespace-nowrap ${
                      vteStartRule === 'next_day'
                        ? 'bg-[#0D7377] text-white font-semibold'
                        : 'text-slate-600 hover:text-[#0B1F3A]'
                    }`}
                  >
                    {lang === 'ar'
                      ? 'أمس (دخول سابق) / اليوم (حديث) — افتراضي'
                      : 'Yesterday (Prior) / Today (Recent) — Default'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setVteStartRule('admission_day');
                      setTargetsDraft((prev) => ({ ...prev, vteStartRule: 'admission_day' }));
                    }}
                    className={`px-3 py-1.5 text-xs rounded transition-colors whitespace-nowrap ${
                      vteStartRule === 'admission_day'
                        ? 'bg-[#0B1F3A] text-white font-semibold'
                        : 'text-slate-600 hover:text-[#0B1F3A]'
                    }`}
                  >
                    {lang === 'ar'
                      ? 'اليوم فقط (جميع المنوّمين)'
                      : 'Today Only (All Inpatients)'}
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block font-medium text-slate-600 mb-1">
                  {t.dashboard.overallCompliance} Target (%)
                </label>
                <input
                  type="number"
                  min={50}
                  max={100}
                  value={targetsDraft.overallComplianceTarget}
                  onChange={(e) =>
                    setTargetsDraft({
                      ...targetsDraft,
                      overallComplianceTarget: Number(e.target.value) || 90,
                    })
                  }
                  className="w-full h-9 px-3 font-mono-data border border-slate-200 rounded-md"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">
                  {t.dashboard.auditCoverage} Target (%)
                </label>
                <input
                  type="number"
                  min={10}
                  max={100}
                  value={targetsDraft.auditCoverageTarget}
                  onChange={(e) =>
                    setTargetsDraft({
                      ...targetsDraft,
                      auditCoverageTarget: Number(e.target.value) || 85,
                    })
                  }
                  className="w-full h-9 px-3 font-mono-data border border-slate-200 rounded-md"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">
                  {t.settings.minSampleSize}
                </label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={targetsDraft.minimumSampleSizeForComparison}
                  onChange={(e) =>
                    setTargetsDraft({
                      ...targetsDraft,
                      minimumSampleSizeForComparison: Math.max(1, Number(e.target.value) || 3),
                    })
                  }
                  className="w-full h-9 px-3 font-mono-data border border-slate-200 rounded-md"
                />
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200">
              <h3 className="text-sm font-semibold text-[#0B1F3A]">
                {t.settings.compositeWeightsTitle}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 mb-4">
                {t.settings.compositeWeightsHelp}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {(
                  [
                    ['initialAssessment', t.physicianIntel.domainInitial],
                    ['vte', t.physicianIntel.domainVte],
                    ['progressNotes', t.physicianIntel.domainProgress],
                    ['consultantReview', t.physicianIntel.domainConsultant],
                    ['operativeNotes', t.physicianIntel.domainOperative],
                    ['dischargeSummary', t.physicianIntel.domainDischarge],
                  ] as Array<[keyof CompositeWeights, string]>
                ).map(([key, label]) => (
                  <div key={key}>
                    <label className="block font-medium text-slate-600 mb-1">{label}</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={targetsDraft.compositeWeights[key]}
                      onChange={(e) => handleWeightChange(key, Number(e.target.value) || 0)}
                      className="w-full h-9 px-3 font-mono-data border border-slate-200 rounded-md"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end pt-3 border-t border-slate-100">
              <button
                type="submit"
                className="h-9 px-4 text-xs font-medium text-white bg-[#0D7377] hover:bg-[#0A5C60] rounded-md"
              >
                {t.common.save}
              </button>
            </div>
          </form>
        </SectionCard>
      )}

      {/* TAB 6: Audit Periods */}
      {tab === 'periods' && (
        <SectionCard title={t.settings.tabPeriods}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!perCode.trim() || !perLabelEn.trim()) return;
              addAuditPeriod({
                id: `per-${perCode}`,
                code: perCode.trim(),
                labelEn: perLabelEn.trim(),
                labelAr: perLabelAr.trim() || perLabelEn.trim(),
                startDate: `${perCode.trim()}-01`,
                endDate: `${perCode.trim()}-28`,
                status: 'open',
              });
            }}
            className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 pb-4 mb-4 border-b border-slate-200 text-xs"
          >
            <input
              type="text"
              required
              value={perCode}
              onChange={(e) => setPerCode(e.target.value)}
              placeholder="YYYY-MM"
              className="h-8 px-2.5 font-mono-data border border-slate-200 rounded"
            />
            <input
              type="text"
              required
              value={perLabelEn}
              onChange={(e) => setPerLabelEn(e.target.value)}
              placeholder="Label (EN)"
              className="h-8 px-2.5 border border-slate-200 rounded"
            />
            <input
              type="text"
              dir="rtl"
              value={perLabelAr}
              onChange={(e) => setPerLabelAr(e.target.value)}
              placeholder="التسمية بالعربية"
              className="h-8 px-2.5 border border-slate-200 rounded"
            />
            <button
              type="submit"
              className="h-8 px-3 text-white bg-[#0B1F3A] rounded font-medium inline-flex items-center justify-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.settings.addPeriod}</span>
            </button>
          </form>

          <div className="divide-y divide-slate-100 text-xs">
            {state.auditPeriods.map((p) => (
              <div key={p.id} className="py-2.5 flex items-center justify-between gap-4">
                <div>
                  <span className="font-mono-data text-slate-400 me-2">{p.code}</span>
                  <span className="font-medium text-[#0B1F3A]">
                    {pickLang(lang, p.labelEn, p.labelAr)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => toggleAuditPeriodStatus(p.id)}
                  className={`text-xs font-medium hover:underline ${
                    p.status === 'open' ? 'text-[#0D7377]' : 'text-slate-500'
                  }`}
                >
                  {p.status === 'open' ? 'Open (Click to Close)' : 'Closed (Click to Reopen)'}
                </button>
              </div>
            ))}
          </div>
        </SectionCard>
      )}

      {/* TAB 7: Excel Templates & Data Management */}
      {tab === 'templates' && (
        <div className="space-y-6">
          <SectionCard
            title={t.dataImport.title}
            subtitle={t.dataImport.subtitle}
          >
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => downloadHospitalReportTemplate('bed_occupancy')}
                className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-medium text-white bg-[#0B1F3A] hover:bg-[#132E52] rounded-md"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{t.dataImport.reportTypes.bed_occupancy} (.xlsx)</span>
              </button>
              <button
                type="button"
                onClick={() => downloadHospitalReportTemplate('discharge')}
                className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-medium text-white bg-[#0B1F3A] hover:bg-[#132E52] rounded-md"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{t.dataImport.reportTypes.discharge} (.xlsx)</span>
              </button>
              <button
                type="button"
                onClick={() => downloadHospitalReportTemplate('drg')}
                className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-medium text-white bg-[#0B1F3A] hover:bg-[#132E52] rounded-md"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{t.dataImport.reportTypes.drg} (.xlsx)</span>
              </button>
            </div>
          </SectionCard>

          <SectionCard title={t.settings.tabTemplates}>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => downloadImportTemplate('xlsx')}
                className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-medium text-white bg-[#0D7377] hover:bg-[#0A5C60] rounded-md"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{t.settings.downloadTemplate}</span>
              </button>
              <button
                type="button"
                onClick={() => downloadImportTemplate('csv')}
                className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{t.settings.downloadCsvTemplate}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveNav('data_import_validation')}
                className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-medium text-[#0B1F3A] bg-white border border-slate-300 rounded-md hover:bg-slate-50"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{t.settings.openImportCenter}</span>
              </button>
            </div>

            {state.importLogs.length > 0 && (
              <div className="mt-6">
                <h3 className="text-xs font-semibold text-[#0B1F3A] mb-2">
                  {t.tracker.importHistory}
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2 pe-3 text-start">{t.common.date}</th>
                        <th className="py-2 px-2 text-start">File</th>
                        <th className="py-2 px-2 text-end">Imported</th>
                        <th className="py-2 px-2 text-end">Updated</th>
                        <th className="py-2 px-2 text-end">Skipped</th>
                        <th className="py-2 ps-2 text-end">Invalid</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono-data">
                      {state.importLogs.map((log) => (
                        <tr key={log.id}>
                          <td className="py-2 pe-3 text-slate-500">
                            {log.timestamp.replace('T', ' ')}
                          </td>
                          <td className="py-2 px-2 text-slate-800 font-sans">{log.fileName}</td>
                          <td className="py-2 px-2 text-end text-emerald-700">{log.importedRows}</td>
                          <td className="py-2 px-2 text-end text-[#0D7377]">{log.updatedRows}</td>
                          <td className="py-2 px-2 text-end text-amber-700">
                            {log.skippedDuplicates}
                          </td>
                          <td className="py-2 ps-2 text-end text-red-700">{log.invalidRows}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </SectionCard>

          <SectionCard
            title={t.settings.dataResetTitle}
            subtitle={t.settings.dataResetDesc}
          >
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-medium text-red-700 border border-red-200 bg-red-50/50 hover:bg-red-50 rounded-md"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t.common.resetDemoData}</span>
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="text-red-700 font-medium">{t.common.resetConfirm}</span>
                <button
                  type="button"
                  onClick={() => {
                    resetAllData();
                    setConfirmReset(false);
                  }}
                  className="h-8 px-3 text-white bg-red-700 hover:bg-red-800 rounded font-medium"
                >
                  {t.common.confirm}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="h-8 px-3 text-slate-600 border border-slate-200 rounded"
                >
                  {t.common.cancel}
                </button>
              </div>
            )}
          </SectionCard>
        </div>
      )}
    </div>
  );
}
