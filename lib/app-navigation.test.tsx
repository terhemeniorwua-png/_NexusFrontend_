import { describe, expect, it } from 'vitest';
import { buildAppNavigation } from './app-navigation';
import type { Workspace } from '@/services/workspaces';

function workspace(type: Workspace['type']): Workspace {
  return {
    id: `workspace-${type.toLowerCase()}`, name: 'Test workspace', slug: 'test-workspace',
    description: null, type, isPersonal: type === 'INDIVIDUAL', visibility: 'PRIVATE',
    status: 'ACTIVE', ownerId: 'user-1', role: 'OWNER', organizationRole: null,
    joinCodeEnabled: false, memberCount: 1, projectCount: 0, teamCount: 0,
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function hrefs(type: Workspace['type']): string[] {
  return buildAppNavigation(workspace(type)).flatMap((section) => section.items.map((item) => item.href));
}

describe('workspace-aware organization navigation', () => {
  it('shows teams in company workspaces but not institution-only groups', () => {
    expect(hrefs('COMPANY')).toContain('/app/teams');
    expect(hrefs('COMPANY')).not.toContain('/app/groups');
    expect(hrefs('COMPANY')).toContain('/app/members');
  });

  it('shows teams and institution groups only for institution workspaces', () => {
    expect(hrefs('INSTITUTION')).toContain('/app/teams');
    expect(hrefs('INSTITUTION')).toContain('/app/groups');
    expect(hrefs('INDIVIDUAL')).not.toContain('/app/teams');
    expect(hrefs('INDIVIDUAL')).not.toContain('/app/groups');
  });

  it('shows the projects entry for all workspace types', () => {
    expect(hrefs('COMPANY')).toContain('/app/projects');
    expect(hrefs('INSTITUTION')).toContain('/app/projects');
    expect(hrefs('INDIVIDUAL')).toContain('/app/projects');
  });

  it.each([
    ['My Tasks', '/app/work/tasks'],
    ['Working Environment', '/app/work/environment'],
    ['My Submissions', '/app/work/submissions'],
    ['Completed Work', '/app/work/completed'],
    ['Resources', '/app/resources'],
  ])('shows the %s entry for all workspace types', (_label, href) => {
    expect(hrefs('COMPANY')).toContain(href);
    expect(hrefs('INSTITUTION')).toContain(href);
    expect(hrefs('INDIVIDUAL')).toContain(href);
  });

  it('shows the messages entry for all workspace types', () => {
    expect(hrefs('COMPANY')).toContain('/app/messages');
    expect(hrefs('INSTITUTION')).toContain('/app/messages');
    expect(hrefs('INDIVIDUAL')).toContain('/app/messages');
  });

  it('shows the meetings entry for all workspace types', () => {
    expect(hrefs('COMPANY')).toContain('/app/meetings');
    expect(hrefs('INSTITUTION')).toContain('/app/meetings');
    expect(hrefs('INDIVIDUAL')).toContain('/app/meetings');
  });

  it('shows the notifications entry for all workspace types', () => {
    expect(hrefs('COMPANY')).toContain('/app/notifications');
    expect(hrefs('INSTITUTION')).toContain('/app/notifications');
    expect(hrefs('INDIVIDUAL')).toContain('/app/notifications');
  });

  it('shows the AI assistant entry for all workspace types', () => {
    expect(hrefs('COMPANY')).toContain('/app/ai');
    expect(hrefs('INSTITUTION')).toContain('/app/ai');
    expect(hrefs('INDIVIDUAL')).toContain('/app/ai');
  });

  it('shows the Nexus Write entry for all workspace types', () => {
    expect(hrefs('COMPANY')).toContain('/app/ai-write');
    expect(hrefs('INSTITUTION')).toContain('/app/ai-write');
    expect(hrefs('INDIVIDUAL')).toContain('/app/ai-write');
  });

  it('shows the AI actions entry for all workspace types', () => {
    expect(hrefs('COMPANY')).toContain('/app/ai-actions');
    expect(hrefs('INSTITUTION')).toContain('/app/ai-actions');
    expect(hrefs('INDIVIDUAL')).toContain('/app/ai-actions');
  });

  // ---------------------------------------------------------------------------
  // New operations entries (P2)
  // ---------------------------------------------------------------------------

  it.each([
    ['Documents', '/app/documents'],
    ['Files', '/app/files'],
    ['Forms', '/app/forms'],
    ['Automations', '/app/automations'],
    ['Insights', '/app/insights'],
  ])('shows %s in the work section for all workspace types', (_label, href) => {
    expect(hrefs('COMPANY')).toContain(href);
    expect(hrefs('INSTITUTION')).toContain(href);
    expect(hrefs('INDIVIDUAL')).toContain(href);
  });

  it('shows Calendar in the communication section for all workspace types', () => {
    expect(hrefs('COMPANY')).toContain('/app/calendar');
    expect(hrefs('INSTITUTION')).toContain('/app/calendar');
    expect(hrefs('INDIVIDUAL')).toContain('/app/calendar');
  });

  it('places Documents, Files, Forms, Automations and Insights in the work section', () => {
    const nav = buildAppNavigation(workspace('COMPANY'));
    const workSection = nav.find((s) => s.id === 'work');
    expect(workSection).toBeDefined();
    const workHrefs = workSection!.items.map((i) => i.href);
    expect(workHrefs).toContain('/app/documents');
    expect(workHrefs).toContain('/app/files');
    expect(workHrefs).toContain('/app/forms');
    expect(workHrefs).toContain('/app/automations');
    expect(workHrefs).toContain('/app/insights');
  });

  it('places Calendar in the communication section', () => {
    const nav = buildAppNavigation(workspace('COMPANY'));
    const commSection = nav.find((s) => s.id === 'communication');
    expect(commSection).toBeDefined();
    const commHrefs = commSection!.items.map((i) => i.href);
    expect(commHrefs).toContain('/app/calendar');
  });

  it('new entries carry icons', () => {
    const nav = buildAppNavigation(workspace('COMPANY'));
    const allItems = nav.flatMap((s) => s.items);
    for (const href of ['/app/documents', '/app/files', '/app/forms', '/app/automations', '/app/insights', '/app/calendar']) {
      const item = allItems.find((i) => i.href === href);
      expect(item, `item for ${href}`).toBeDefined();
      expect(item!.icon, `icon for ${href}`).toBeDefined();
    }
  });

  it('new entries require workspace:view permission', () => {
    const nav = buildAppNavigation(workspace('COMPANY'));
    const allItems = nav.flatMap((s) => s.items);
    for (const href of ['/app/documents', '/app/files', '/app/forms', '/app/automations', '/app/insights', '/app/calendar']) {
      const item = allItems.find((i) => i.href === href);
      expect(item!.permissions, `permissions for ${href}`).toContain('workspace:view');
    }
  });

  it('audit log remains restricted to company and institution workspaces', () => {
    expect(hrefs('COMPANY')).toContain('/app/audit');
    expect(hrefs('INSTITUTION')).toContain('/app/audit');
    expect(hrefs('INDIVIDUAL')).not.toContain('/app/audit');
  });

  it('no new entry restricts by workspaceKinds (all workspace types see them)', () => {
    const nav = buildAppNavigation(workspace('INDIVIDUAL'));
    const allItems = nav.flatMap((s) => s.items);
    for (const href of ['/app/documents', '/app/files', '/app/forms', '/app/automations', '/app/insights', '/app/calendar']) {
      expect(allItems.some((i) => i.href === href), `${href} should be visible for INDIVIDUAL`).toBe(true);
    }
  });
});
