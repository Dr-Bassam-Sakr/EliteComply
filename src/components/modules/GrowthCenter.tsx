import React from 'react';
import { useApp } from '../../context/AppContext';
import { pickLang } from '../../i18n/translations';
import { GrowthModulePhase } from '../../types/models';
import { GovernanceNotice, PageHeader, SectionCard } from '../ui/CommonUI';

export function GrowthCenter() {
  const { state, lang, t, toggleDepartmentActive, toggleRequirementActive } = useApp();

  const activeModules = state.growthModules.filter((m) => m.phase === 'active');
  const futureModules = state.growthModules.filter((m) => m.phase !== 'active');

  const phaseLabel = (phase: GrowthModulePhase) => {
    if (phase === 'active') return t.growth.phaseActive;
    if (phase === 'available') return t.growth.phaseAvailable;
    if (phase === 'in_development') return t.growth.phaseInDev;
    return t.growth.phasePlanned;
  };

  const phaseTone = (phase: GrowthModulePhase) => {
    if (phase === 'active') return 'text-emerald-700 font-semibold';
    if (phase === 'available') return 'text-[#0D7377] font-medium';
    if (phase === 'in_development') return 'text-amber-700 font-medium';
    return 'text-slate-500';
  };

  return (
    <div className="space-y-6">
      <PageHeader title={t.growth.title} subtitle={t.growth.subtitle} />

      <GovernanceNotice variant="warning" text={t.growth.honestBanner} />

      {/* Active Core Modules */}
      <SectionCard title={t.growth.activeCore}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {activeModules.map((mod) => (
            <div
              key={mod.id}
              className="border border-slate-200 rounded-md p-4 flex flex-col justify-between gap-2 bg-slate-50/40"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-500">
                    {pickLang(lang, mod.domainEn, mod.domainAr)}
                  </span>
                  <span className={phaseTone(mod.phase)}>{phaseLabel(mod.phase)}</span>
                </div>
                <h3 className="text-sm font-semibold text-[#0B1F3A] mt-1">
                  {pickLang(lang, mod.nameEn, mod.nameAr)}
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  {pickLang(lang, mod.summaryEn, mod.summaryAr)}
                </p>
              </div>
              <div className="text-[11px] text-slate-500 pt-2 border-t border-slate-200/70">
                {pickLang(lang, mod.dependenciesEn, mod.dependenciesAr)}
              </div>
            </div>
          ))}
        </div>
      </SectionCard>

      {/* Future Expansion Modules Roadmap */}
      <SectionCard title={t.growth.expansionRoadmap}>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {futureModules.map((mod) => (
            <div
              key={mod.id}
              className="border border-slate-200 rounded-md p-4 flex flex-col justify-between gap-3 bg-white"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-400">
                    {pickLang(lang, mod.domainEn, mod.domainAr)}
                  </span>
                  <span className={phaseTone(mod.phase)}>{phaseLabel(mod.phase)}</span>
                </div>
                <h3 className="text-sm font-semibold text-[#0B1F3A] mt-1.5">
                  {pickLang(lang, mod.nameEn, mod.nameAr)}
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  {pickLang(lang, mod.summaryEn, mod.summaryAr)}
                </p>
              </div>
              <div className="text-[11px] text-slate-500 pt-2.5 border-t border-slate-100">
                <span className="font-medium text-slate-600">{t.growth.dependencies}: </span>
                {pickLang(lang, mod.dependenciesEn, mod.dependenciesAr)}
              </div>
            </div>
          ))}
        </div>
      </SectionCard>

      {/* Administrator Quick Configuration (Real Functional Toggles) */}
      <SectionCard title={t.growth.quickConfig} subtitle={t.growth.quickConfigDesc}>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div>
            <h3 className="text-xs font-semibold text-[#0B1F3A] pb-2 mb-2 border-b border-slate-200">
              {t.common.department} ({state.departments.filter((d) => d.active).length}/
              {state.departments.length})
            </h3>
            <div className="divide-y divide-slate-100">
              {state.departments.map((d) => (
                <label
                  key={d.id}
                  className="py-2 flex items-center justify-between gap-3 text-xs cursor-pointer"
                >
                  <div>
                    <span className="font-medium text-slate-800">
                      {pickLang(lang, d.nameEn, d.nameAr)}
                    </span>
                    <span className="text-slate-400 ms-2 font-mono-data">{d.code}</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={d.active}
                    onChange={() => toggleDepartmentActive(d.id)}
                    className="h-4 w-4 accent-[#0D7377]"
                  />
                </label>
              ))}
            </div>
          </div>

          <div>
            <h3 className="text-xs font-semibold text-[#0B1F3A] pb-2 mb-2 border-b border-slate-200">
              {t.settings.tabRequirements} ({state.requirements.filter((r) => r.active).length}/
              {state.requirements.length})
            </h3>
            <div className="divide-y divide-slate-100 max-h-[320px] overflow-y-auto pe-1">
              {state.requirements.map((r) => (
                <label
                  key={r.id}
                  className="py-2 flex items-center justify-between gap-3 text-xs cursor-pointer"
                >
                  <div>
                    <span className="font-medium text-slate-800">
                      {pickLang(lang, r.nameEn, r.nameAr)}
                    </span>
                    <span className="text-slate-400 ms-2 font-mono-data">{r.code}</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={r.active}
                    onChange={() => toggleRequirementActive(r.id)}
                    className="h-4 w-4 accent-[#0D7377]"
                  />
                </label>
              ))}
            </div>
          </div>
        </div>
      </SectionCard>

      {/* Architecture Readiness Disclosure */}
      <SectionCard title={t.growth.futureArchTitle}>
        <p className="text-xs text-slate-600 leading-relaxed">{t.growth.futureArchDesc}</p>
      </SectionCard>
    </div>
  );
}
