'use client';

import { useCallback, useEffect, useState } from 'react';
import StudentListAvatar from '@/components/student/StudentListAvatar';
import {
  Award,
  BookOpen,
  Briefcase,
  CheckCircle2,
  CircleAlert,
  FileText,
  Folder,
  GraduationCap,
  Languages,
  Link as LinkIcon,
  Mail,
  MapPin,
  Phone,
  UserRound,
  Users,
  ArrowLeft,
} from 'lucide-react';
import Link from 'next/link';
import { formatStatus } from '@/lib/utils';
import { formatPreferenceList, jobTypeLabels, travelLabel, workModeLabels } from '@/lib/studentJobPreferences';
import CollegeStudentCvsPanel from '@/components/college/CollegeStudentCvsPanel';
import CollegeStudentCertificationsPanel from '@/components/college/CollegeStudentCertificationsPanel';
import CvViewDownloadButtons from '@/components/student/CvViewDownloadButtons';
import { appendCvDownloadParam } from '@/lib/studentCvApiPaths';
import {
  getCompletedSectionCount,
  getProfileSectionTotal,
  PROFILE_SECTION_TOTAL,
} from '@/lib/studentProfileSections';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { StatusBadge } from '@/components/ui/status-badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

export { getCompletedSectionCount } from '@/lib/studentProfileSections';

const SECTION_TOTAL = PROFILE_SECTION_TOTAL;

const PROFILE_SECTION_TABS = [
  { id: 'student-section-basic', label: 'Basic' },
  { id: 'student-section-education', label: 'Education' },
  { id: 'student-section-skills', label: 'Skills' },
  { id: 'student-section-projects', label: 'Projects' },
  { id: 'student-section-certifications', label: 'Certifications' },
  { id: 'student-section-documents', label: 'Documents' },
  { id: 'student-section-activities', label: 'Experience' },
];

function StudentProfileSectionNav({ activeId, onSelect }) {
  return (
    <nav className="overflow-x-auto border-y px-4 py-2" aria-label="Profile sections">
      <Tabs value={activeId} onValueChange={onSelect}>
      <TabsList variant="line" className="min-w-max">
        {PROFILE_SECTION_TABS.map((tab) => {
          return (
            <TabsTrigger
              key={tab.id}
              value={tab.id}
              id={`tab-${tab.id}`}
              aria-controls={tab.id}
            >
              {tab.label}
            </TabsTrigger>
          );
        })}
      </TabsList>
      </Tabs>
    </nav>
  );
}

function list(value) {
  return Array.isArray(value) ? value : [];
}

function present(value) {
  return value !== null && value !== undefined && value !== '';
}

function valueOrDash(value) {
  return present(value) ? value : '—';
}

function formatPercent(value) {
  return present(value) ? `${Number(value).toFixed(2)}%` : '—';
}

function formatDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
}

function formatPeriod(start, end) {
  const from = formatDate(start);
  const to = formatDate(end) || 'Present';
  if (!from && !end) return '';
  return `${from || 'Started'} - ${to}`;
}

function InfoItem({ label, value, mono = false }) {
  return (
    <div className="rounded-lg border bg-muted/20 p-3">
      <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className={mono ? 'mt-1 break-words font-mono font-medium' : 'mt-1 break-words font-medium'}>
        {valueOrDash(value)}
      </div>
    </div>
  );
}

function Section({ id, icon: Icon, title, description, children }) {
  return (
    <Card id={id} className="student-profile-section-anchor scroll-mt-24">
      <CardHeader>
        <div className="flex items-start gap-3">
        <div className="rounded-lg bg-muted p-2 text-muted-foreground" aria-hidden="true"><Icon /></div>
        <div>
          <CardTitle>{title}</CardTitle>
          {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
        </div>
        </div>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function EmptyState({ children = 'No records added yet.' }) {
  return <div className="border-border rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{children}</div>;
}

function TagList({ items, tone = 'indigo' }) {
  const values = list(items).filter(Boolean);
  if (!values.length) return <EmptyState>No tags added yet.</EmptyState>;
  return (
    <div className="student-tag-list">
      {values.map((item) => {
        const label = typeof item === 'string' ? item : item.name || item.title;
        const meta = typeof item === 'string' ? '' : item.proficiency;
        return (
          <Badge key={`${label}-${meta || ''}`} variant="secondary">
            {label}
            {meta ? <span className="ml-1 opacity-70">· {meta}</span> : null}
          </Badge>
        );
      })}
    </div>
  );
}

function VerificationPill({ verified }) {
  return verified ? (
    <StatusBadge tone="green"><CheckCircle2 aria-hidden /> Verified</StatusBadge>
  ) : (
    <StatusBadge tone="amber"><CircleAlert aria-hidden /> Pending verification</StatusBadge>
  );
}

function ActivityList({ items, empty }) {
  const rows = list(items);
  if (!rows.length) return <EmptyState>{empty}</EmptyState>;
  return (
    <div className="student-list-stack">
      {rows.map((item, index) => (
        <Card key={`${item.title || item.organization || 'activity'}-${index}`} size="sm">
          <CardContent>
          <div>
            <div className="student-list-title">{item.title || item.name || 'Activity'}</div>
            <div className="student-list-meta">
              {[item.organization || item.issuer, item.period || item.year].filter(Boolean).join(' · ')}
            </div>
          </div>
          {item.description && <p>{item.description}</p>}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export default function StudentProfileView({ student, onVerify, readOnly = false }) {
  const [activeSection, setActiveSection] = useState(PROFILE_SECTION_TABS[0].id);

  const scrollToSection = useCallback((sectionId) => {
    const el = document.getElementById(sectionId);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setActiveSection(sectionId);
  }, []);

  useEffect(() => {
    if (!student?.id) return undefined;
    const sectionIds = PROFILE_SECTION_TABS.map((t) => t.id);
    const elements = sectionIds.map((id) => document.getElementById(id)).filter(Boolean);
    if (!elements.length) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        const top = visible[0]?.target?.id;
        if (top && sectionIds.includes(top)) setActiveSection(top);
      },
      { rootMargin: '-12% 0px -55% 0px', threshold: [0.1, 0.35, 0.6] },
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [student?.id]);

  if (!student) return null;

  const resumeHref =
    (student.resumeViewUrl && String(student.resumeViewUrl).trim()) ||
    (student.resumeUrl && String(student.resumeUrl).trim()) ||
    (student.sections?.documents?.resumeUrl && String(student.sections.documents.resumeUrl).trim()) ||
    '';

  const sections = student.sections || {};
  const basic = sections.basic || {};
  const education = sections.education || {};
  const skills = sections.skills || {};
  const documents = sections.documents || {};
  const activities = sections.activities || {};
  const projects = list(sections.projects);
  const completed = getCompletedSectionCount(student);
  const total = getProfileSectionTotal(student);
  const profileLinks = [
    { label: 'LinkedIn', value: student.linkedinUrl },
    { label: 'GitHub', value: student.githubUrl },
    { label: 'Portfolio', value: student.portfolioUrl },
    ...list(basic.profileLinks).map((link) => ({ label: link.title || link.kind || 'Link', value: link.url })),
  ].filter((link, index, arr) => link.value && arr.findIndex((other) => other.value === link.value) === index);

  return (
    <div className="animate-fadeIn flex flex-col gap-4">
      <div
        className="flex flex-wrap items-center justify-between gap-2"
      >
        <Button variant="ghost" size="sm" render={<Link href="/dashboard/college/students" />}>
          <ArrowLeft data-icon="inline-start" aria-hidden />
          Back to students
        </Button>
        {!readOnly ? (
          <Button variant="outline" size="sm" render={<Link href={`/dashboard/college/students/${student.id}/edit`} />}>
            Edit student
          </Button>
        ) : null}
      </div>

      <Card className="gap-0 py-0" aria-labelledby="student-detail-title">
        <header className="flex flex-wrap items-center justify-between gap-4 bg-muted/40 p-6">
          <div className="student-detail-identity">
            <StudentListAvatar
              photo={student.photo}
              name={student.name}
              size={56}
              className="student-detail-avatar"
            />
            <div>
              <h2 id="student-detail-title">{student.name}</h2>
              <div className="student-detail-subtitle">{student.roll || student.systemId}</div>
              <div className="student-detail-badges">
                <VerificationPill verified={student.verified} />
                <StatusBadge tone="indigo">Sections {completed}/{total}</StatusBadge>
              </div>
            </div>
          </div>
          <div className="student-detail-header-actions" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
            {resumeHref ? (
              <CvViewDownloadButtons
                viewUrl={resumeHref}
                downloadUrl={appendCvDownloadParam(resumeHref)}
                viewLabel="View resume"
              />
            ) : (
              <StatusBadge tone="gray">No resume uploaded</StatusBadge>
            )}
          </div>
        </header>

        <div className="grid gap-3 border-t p-6 sm:grid-cols-2 lg:grid-cols-3" aria-label="Student summary">
          <InfoItem label="Department" value={student.dept} />
          <InfoItem label="Degree pursued" value={student.degreePursued} />
          <InfoItem label="CGPA" value={present(student.cgpa) ? Number(student.cgpa).toFixed(2) : '—'} />
          <InfoItem label="Batch (joining AY)" value={student.batch} />
          <InfoItem label="Admission year" value={student.batchYear} />
          <InfoItem label="Graduation year" value={student.graduationYear} />
        </div>

        <StudentProfileSectionNav activeId={activeSection} onSelect={scrollToSection} />

        <div className="flex flex-col gap-4 p-4 sm:p-6">
          <Section
            id="student-section-basic"
            icon={UserRound}
            title="Basic Details"
            description="Identity, contact, academic context, and profile links."
          >
            <div className="student-detail-grid">
              <InfoItem label="System ID" value={student.systemId} mono />
              <InfoItem label="Roll No." value={student.roll} mono />
              <InfoItem label="Enrollment No." value={student.enrollmentNumber} mono />
              <InfoItem label="Institution" value={basic.institutionName} />
              <InfoItem label="Department" value={student.dept} />
              <InfoItem label="Degree pursued" value={student.degreePursued} />
              <InfoItem label="Specialisation" value={student.specialization} />
              <InfoItem label="Batch (joining academic year)" value={student.batch} mono />
              <InfoItem label="Admission year" value={student.batchYear} />
              <InfoItem label="Graduation year" value={student.graduationYear} />
              <InfoItem label="Email" value={student.email} />
              <InfoItem
                label="Communication Email"
                value={(student.communicationEmail && String(student.communicationEmail).trim()) || student.email}
              />
              <InfoItem label="Phone" value={student.phone} />
              <InfoItem label="Gender" value={student.gender} />
              <InfoItem label="Category" value={student.diversityCategory} />
              <InfoItem label="Preferred job titles" value={formatPreferenceList(student.preferredJobTitles)} />
              <InfoItem label="Preferred job type" value={jobTypeLabels(student.preferredJobTypes).join(', ') || 'No preference'} />
              <InfoItem label="Preferred Locations" value={formatPreferenceList(student.preferredLocations)} />
              <InfoItem label="Preferred work mode" value={workModeLabels(student.preferredWorkModes).join(', ') || 'No preference'} />
              <InfoItem label="Relocation" value={student.willingToRelocate ? 'Open to relocate' : 'Not open to relocate'} />
              <InfoItem label="Travel" value={travelLabel(student.willingToTravel)} />
            </div>
            {student.bio && <p className="student-bio">{student.bio}</p>}
            <div className="student-link-row">
              {student.email && <span><Mail size={13} /> {student.email}</span>}
              {student.phone && <span><Phone size={13} /> {student.phone}</span>}
              {list(student.preferredLocations).length > 0 && <span><MapPin size={13} /> {formatPreferenceList(student.preferredLocations)}</span>}
              {profileLinks.map((link) => (
                <a key={link.value} href={link.value} target="_blank" rel="noreferrer">
                  <LinkIcon size={13} /> {link.label}
                </a>
              ))}
            </div>
          </Section>

          <Section
            id="student-section-education"
            icon={GraduationCap}
            title="Education Details"
            description="Academic records, scores, and backlog status."
          >
            {list(education.records).length ? (
              <div className="student-list-stack">
                {education.records.map((record, index) => (
                  <article key={`${record.institution}-${record.degree}-${index}`} className="student-list-row">
                    <div>
                      <div className="student-list-title">{record.degree} · {record.fieldOfStudy || 'Field not specified'}</div>
                      <div className="student-list-meta">
                        {[record.institution, [record.startYear, record.endYear].filter(Boolean).join('-'), record.grade].filter(Boolean).join(' · ')}
                      </div>
                    </div>
                    {record.description && <p>{record.description}</p>}
                  </article>
                ))}
              </div>
            ) : (
              <EmptyState>No education records added yet.</EmptyState>
            )}
            <div className="student-score-table">
              <div className="student-score-row">
                <span>CGPA</span>
                <strong>{present(student.cgpa) ? Number(student.cgpa).toFixed(2) : '—'}</strong>
              </div>
              <div className="student-score-row">
                <span>Class X</span>
                <strong>{formatPercent(student.tenthPercentage)}</strong>
              </div>
              <div className="student-score-row">
                <span>Class XII</span>
                <strong>{formatPercent(student.twelfthPercentage)}</strong>
              </div>
              <div className="student-score-row">
                <span>Active Backlogs</span>
                <strong>{education.backlogs?.active ?? student.backlogsActive ?? 0}</strong>
              </div>
              <div className="student-score-row">
                <span>Total Backlogs</span>
                <strong>{education.backlogs?.total ?? student.backlogsHistory ?? 0}</strong>
              </div>
            </div>
          </Section>

          <Section
            id="student-section-skills"
            icon={Languages}
            title="Skills, Subjects & Languages"
            description="Technical strengths and communication readiness."
          >
            <div className="student-subsection-title">Technical Skills</div>
            <TagList items={skills.skills} />
            <div className="student-subsection-title">Languages</div>
            <TagList items={skills.languages} tone="blue" />
            <div className="student-subsection-title">Subjects</div>
            <TagList items={skills.subjects} tone="gray" />
          </Section>

          <Section
            id="student-section-projects"
            icon={Folder}
            title="Projects"
            description="Student project evidence, timelines, and technical tags."
          >
            {projects.length ? (
              <div className="student-list-stack">
                {projects.map((project, index) => (
                  <article key={`${project.title}-${index}`} className="student-list-row">
                    <div>
                      <div className="student-list-title">{project.title}</div>
                      <div className="student-list-meta">{formatPeriod(project.startDate, project.endDate)}</div>
                    </div>
                    {project.description && <p>{project.description}</p>}
                    <TagList items={project.techStack} tone="indigo" />
                  </article>
                ))}
              </div>
            ) : (
              <EmptyState>No projects added yet.</EmptyState>
            )}
          </Section>

          <Section
            id="student-section-certifications"
            icon={Award}
            title="Certifications"
            description="Certifications the student recorded. These entries are not independently verified."
          >
            <CollegeStudentCertificationsPanel studentId={student.id} />
          </Section>

          <Section
            id="student-section-documents"
            icon={FileText}
            title="Resume, Documents & Write-ups"
            description="Resume and document artifacts available in the student profile."
          >
            <div className="student-list-stack">
              <div className="student-subsection-title" style={{ marginBottom: '0.5rem' }}>
                Uploaded CVs
              </div>
              <CollegeStudentCvsPanel studentId={student.id} />
              {resumeHref ? (
                <article className="student-list-row">
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', width: '100%' }}>
                    <div>
                      <div className="student-list-title">Primary Resume</div>
                                            <div className="student-list-meta">
                        {student.resumeFileName || 'Uploaded by student'}
                      </div>
                    </div>
                    <CvViewDownloadButtons
                      viewUrl={resumeHref}
                      downloadUrl={appendCvDownloadParam(resumeHref)}
                      viewLabel="Open resume"
                    />
                  </div>
                </article>
              ) : null}
              {list(documents.documents).map((doc, index) => (
                <article key={`${doc.name}-${index}`} className="student-list-row">
                  <div>
                    <div className="student-list-title">{doc.name}</div>
                    <div className="student-list-meta">
                      {[formatStatus(doc.type), doc.verified ? 'Verified' : 'Pending verification'].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                </article>
              ))}
              {!documents.resumeUrl && !student.resumeUrl && !list(documents.documents).length ? (
                <EmptyState>No documents added yet.</EmptyState>
              ) : null}
            </div>
          </Section>

          <Section
            id="student-section-activities"
            icon={Briefcase}
            title="Experience & Activities"
            description="Work experience, responsibilities, achievements, and campus involvement."
          >
            <div className="student-activity-grid">
              <div>
                <div className="student-subsection-title"><Briefcase size={14} /> Internship & Work Ex</div>
                <ActivityList items={activities.workExperience} empty="No internship or work experience added yet." />
              </div>
              <div>
                <div className="student-subsection-title"><Users size={14} /> Positions of Responsibility</div>
                <ActivityList items={activities.responsibilities} empty="No positions of responsibility added yet." />
              </div>
              <div>
                <div className="student-subsection-title"><Award size={14} /> Accomplishments</div>
                <ActivityList items={activities.accomplishments} empty="No accomplishments added yet." />
              </div>
              <div>
                <div className="student-subsection-title"><BookOpen size={14} /> Volunteering & Extra-curricular</div>
                <ActivityList items={[...list(activities.volunteering), ...list(activities.extracurriculars)]} empty="No volunteering or extra-curricular activities added yet." />
              </div>
            </div>
          </Section>
        </div>

        <CardFooter className="justify-end gap-2 border-t py-4">
          {onVerify ? (
            student.verified ? (
              <Button type="button" variant="ghost" onClick={() => onVerify(student.id, false)}>Clear Verification</Button>
            ) : (
              <Button type="button" onClick={() => onVerify(student.id, true)}>
                <CheckCircle2 data-icon="inline-start" /> Mark Verified
              </Button>
            )
          ) : null}
          <Button variant="outline" render={<Link href="/dashboard/college/students" />}>Back to list</Button>
        </CardFooter>
      </Card>
    </div>
  );
}
