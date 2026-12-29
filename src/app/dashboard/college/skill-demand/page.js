'use client';

import ResponsiveWrapper from '@/components/mobile/ResponsiveWrapper';
import CollegeSkillDemandSection from '@/components/skillInsights/CollegeSkillDemandSection';

// The same component in both slots keeps filters and loaded data when the width crosses the breakpoint.
export default function CollegeSkillDemandPage() {
  return (
    <ResponsiveWrapper
      desktopView={<CollegeSkillDemandSection />}
      mobileView={<CollegeSkillDemandSection mobile />}
    />
  );
}
