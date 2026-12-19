import React, { lazy, Suspense } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppShell } from './components/layout/AppShell';

const ExecutiveDashboard = lazy(() =>
  import('./components/modules/ExecutiveDashboard').then((m) => ({
    default: m.ExecutiveDashboard,
  }))
);
const DataImportValidation = lazy(() =>
  import('./components/modules/DataImportValidation').then((m) => ({
    default: m.DataImportValidation,
  }))
);
const DepartmentIntelligence = lazy(() =>
  import('./components/modules/DepartmentIntelligence').then((m) => ({
    default: m.DepartmentIntelligence,
  }))
);
const PhysicianIntelligence = lazy(() =>
  import('./components/modules/PhysicianIntelligence').then((m) => ({
    default: m.PhysicianIntelligence,
  }))
);
const PatientTracker = lazy(() =>
  import('./components/modules/PatientTracker').then((m) => ({
    default: m.PatientTracker,
  }))
);
const ClinicalAudit = lazy(() =>
  import('./components/modules/ClinicalAudit').then((m) => ({
    default: m.ClinicalAudit,
  }))
);
const BenefitsDeficiencies = lazy(() =>
  import('./components/modules/BenefitsDeficiencies').then((m) => ({
    default: m.BenefitsDeficiencies,
  }))
);
const CorrectiveActions = lazy(() =>
  import('./components/modules/CorrectiveActions').then((m) => ({
    default: m.CorrectiveActions,
  }))
);
const PerformanceTracking = lazy(() =>
  import('./components/modules/PerformanceTracking').then((m) => ({
    default: m.PerformanceTracking,
  }))
);
const ReportsCenter = lazy(() =>
  import('./components/modules/ReportsCenter').then((m) => ({
    default: m.ReportsCenter,
  }))
);
const GrowthCenter = lazy(() =>
  import('./components/modules/GrowthCenter').then((m) => ({
    default: m.GrowthCenter,
  }))
);
const SettingsModule = lazy(() =>
  import('./components/modules/SettingsModule').then((m) => ({
    default: m.SettingsModule,
  }))
);

function ModuleSkeleton() {
  return (
    <div className="space-y-6 animate-pulse" aria-busy="true" aria-label="Loading module">
      <div className="pb-5 border-b border-slate-200/70 space-y-2">
        <div className="h-7 w-52 rounded-lg bg-slate-200/80" />
        <div className="h-4 w-80 max-w-full rounded bg-slate-200/60" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((idx) => (
          <div key={idx} className="surface-card rounded-xl p-4 h-24 space-y-3">
            <div className="h-3 w-24 rounded bg-slate-200/70" />
            <div className="h-7 w-16 rounded bg-slate-200/90" />
          </div>
        ))}
      </div>
      <div className="surface-card rounded-xl h-64" />
    </div>
  );
}

function ActiveModuleView() {
  const { activeNav } = useApp();

  const renderModule = () => {
    switch (activeNav) {
      case 'executive_dashboard':
        return <ExecutiveDashboard />;
      case 'data_import_validation':
        return <DataImportValidation />;
      case 'department_intelligence':
        return <DepartmentIntelligence />;
      case 'physician_intelligence':
        return <PhysicianIntelligence />;
      case 'patient_tracker':
        return <PatientTracker />;
      case 'clinical_audit':
        return <ClinicalAudit />;
      case 'benefits_deficiencies':
        return <BenefitsDeficiencies />;
      case 'corrective_actions':
        return <CorrectiveActions />;
      case 'performance_tracking':
        return <PerformanceTracking />;
      case 'reports_review':
        return <ReportsCenter />;
      case 'growth_center':
        return <GrowthCenter />;
      case 'settings':
        return <SettingsModule />;
      default:
        return <ExecutiveDashboard />;
    }
  };

  return <Suspense fallback={<ModuleSkeleton />}>{renderModule()}</Suspense>;
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <AppShell>
          <ActiveModuleView />
        </AppShell>
      </AppProvider>
    </ErrorBoundary>
  );
}
