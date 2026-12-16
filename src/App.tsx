import React from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppShell } from './components/layout/AppShell';
import { ExecutiveDashboard } from './components/modules/ExecutiveDashboard';
import { DataImportValidation } from './components/modules/DataImportValidation';
import { DepartmentIntelligence } from './components/modules/DepartmentIntelligence';
import { PhysicianIntelligence } from './components/modules/PhysicianIntelligence';
import { PatientTracker } from './components/modules/PatientTracker';
import { ClinicalAudit } from './components/modules/ClinicalAudit';
import { BenefitsDeficiencies } from './components/modules/BenefitsDeficiencies';
import { CorrectiveActions } from './components/modules/CorrectiveActions';
import { PerformanceTracking } from './components/modules/PerformanceTracking';
import { ReportsCenter } from './components/modules/ReportsCenter';
import { GrowthCenter } from './components/modules/GrowthCenter';
import { SettingsModule } from './components/modules/SettingsModule';

function ActiveModuleView() {
  const { activeNav } = useApp();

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
