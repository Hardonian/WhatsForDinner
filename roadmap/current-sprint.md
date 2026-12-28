# Current Sprint Roadmap

Generated: 2026-12-28T15:46:01.608Z

## Overview

This roadmap is automatically generated from TODO/FIXME comments in the codebase.

**Total TODOs**: 75
**Total Epics**: 5
**Estimated Effort**: 108 story points

## Epics

### App: web

**Effort**: 67 story points
**Items**: 42

- [ ] **HACK** (high): the service</li>
  - File: `apps/web/src/app/(marketing)/terms/page.tsx:57`
- [ ] **HACK** (high): that will change your life! #cooking #dinner #recipe',
  - File: `apps/web/src/lib/federatedGateway.ts:455`
- [ ] **TODO** (medium): Add customization options */}
  - File: `apps/web/src/components/grocery/AvatarDisplay.tsx:165`
- [ ] **TODO** (medium): Send push notification
  - File: `apps/web/src/lib/expiration-service.ts:168`
- [ ] **TODO** (medium): Load from database for user customizations
  - File: `apps/web/src/lib/grocery/avatar.ts:76`
- [ ] **TODO** (medium): Save to database
  - File: `apps/web/src/lib/grocery/avatar.ts:94`
- [ ] **TODO** (medium): Fetch from database
  - File: `apps/web/src/lib/grocery/gamification.ts:155`
- [ ] **TODO** (medium): Implement config persistence
  - File: `apps/web/src/lib/grocery/grocery-manager.ts:135`
- [ ] **TODO** (medium): Implement database persistence
  - File: `apps/web/src/lib/grocery/quiz.ts:205`
- [ ] **TODO** (medium): Save to database
  - File: `apps/web/src/lib/grocery/social.ts:51`
- [ ] **TODO** (medium): Send notifications to shared users
  - File: `apps/web/src/lib/grocery/social.ts:52`
- [ ] **TODO** (medium): Award points for sharing
  - File: `apps/web/src/lib/grocery/social.ts:53`
- [ ] **TODO** (medium): Fetch from database
  - File: `apps/web/src/lib/grocery/social.ts:59`
- [ ] **TODO** (medium): Add collaborator to list
  - File: `apps/web/src/lib/grocery/social.ts:64`
- [ ] **TODO** (medium): Send notification
  - File: `apps/web/src/lib/grocery/social.ts:65`
- [ ] **TODO** (medium): Award points for collaboration
  - File: `apps/web/src/lib/grocery/social.ts:66`
- [ ] **TODO** (medium): Save to database
  - File: `apps/web/src/lib/grocery/social.ts:79`
- [ ] **TODO** (medium): Fetch from database
  - File: `apps/web/src/lib/grocery/social.ts:84`
- [ ] **TODO** (medium): Fetch from database
  - File: `apps/web/src/lib/grocery/social.ts:89`
- [ ] **TODO** (medium): Save to database
  - File: `apps/web/src/lib/grocery/social.ts:104`
- [ ] **TODO** (medium): Implement when Loblaws API is available
  - File: `apps/web/src/lib/grocery/stores/loblaws-adapter.ts:48`
- [ ] **TODO** (medium): Implement Metro API when available
  - File: `apps/web/src/lib/grocery/stores/metro-adapter.ts:40`
- [ ] **TODO** (medium): Implement Sobeys API when available
  - File: `apps/web/src/lib/grocery/stores/sobeys-adapter.ts:40`
- [ ] **NOTE** (low): This file should not be edited
  - File: `apps/web/next-env.d.ts:6`
- [ ] **NOTE** (low): actualRisk might be different due to test environment
  - File: `apps/web/src/__tests__/security.test.ts:119`
- [ ] **NOTE** (low): Make sure you've run migration 016_metrics_calculations.sql
  - File: `apps/web/src/app/admin/(console)/yc-metrics/page.tsx:124`
- [ ] **NOTE** (low): </strong> Commissions are tracked in real-time but paid monthly.
  - File: `apps/web/src/app/affiliate/page.tsx:541`
- [ ] **NOTE** (low): dietarySubstitutions.includes('gluten-free') ? 'Gluten-Free Penne' : 'Standard Penne' },
  - File: `apps/web/src/app/api/recipes/customize/route.ts:32`
- [ ] **NOTE** (low): spicinessLevel === 'spicy' ? 'Added red pepper flakes' : 'Mild Italian herbs' },
  - File: `apps/web/src/app/api/recipes/customize/route.ts:35`
- [ ] **NOTE** (low): dietarySubstitutions.includes('dairy-free') ? 'Coconut cream or cashew cream' : 'Heavy whipping cream' },
  - File: `apps/web/src/app/api/recipes/customize/route.ts:36`
- [ ] **NOTE** (low): </strong> After submitting, you&apos;ll receive an email verification link. Your
  - File: `apps/web/src/app/privacy/requests/page.tsx:285`
- [ ] **NOTE** (low): / Technique</label>
  - File: `apps/web/src/components/recipes/ForkableRecipeTree.tsx:610`
- [ ] **NOTE** (low): In a real implementation, you'd want a separate votes table
  - File: `apps/web/src/components/social/FamilyCookOff.tsx:87`
- [ ] **NOTE** (low): ATT requires a native plugin
  - File: `apps/web/src/lib/capacitor/att-prompt.ts:12`
- [ ] **NOTE** (low): Loblaws may not have public API. This adapter supports:
  - File: `apps/web/src/lib/grocery/stores/loblaws-adapter.ts:9`
- [ ] **NOTE** (low): Walmart has a public API with free tier
  - File: `apps/web/src/lib/grocery/stores/walmart-adapter.ts:13`
- [ ] **NOTE** (low): catalog.json path relative to web app root
  - File: `apps/web/src/lib/monetization/monetization-manager.ts:13`
- [ ] **NOTE** (low): LRUCache doesn't have delete method in our implementation
  - File: `apps/web/src/lib/performance/cache-strategy.ts:176`
- [ ] **NOTE** (low): This is a simplified version. In production, use crypto.subtle.digest
  - File: `apps/web/src/lib/privacy/redaction.ts:82`
- [ ] **NOTE** (low): This should be called with user context if available
  - File: `apps/web/src/lib/trust-flags.ts:139`
- [ ] **NOTE** (low): In real tests, create a test user via Supabase Auth
  - File: `apps/web/tests/privacy-acceptance.spec.ts:22`
- [ ] **NOTE** (low): This test may need adjustment based on actual RLS configuration
  - File: `apps/web/tests/privacy-acceptance.spec.ts:151`

### Scripts & Automation

**Effort**: 18 story points
**Items**: 13

- [ ] **TODO** (medium): Refactor to async to use secretsManager.getSecret()
  - File: `scripts/healthcheck.js:13`
- [ ] **TODO** (medium): Implement E2E test
  - File: `scripts/increase-test-coverage.ts:75`
- [ ] **TODO** (medium): Implement test
  - File: `scripts/increase-test-coverage.ts:90`
- [ ] **TODO** (medium): Create table ${table}`);
  - File: `scripts/schema-health-check.ts:244`
- [ ] **TODO** (medium): Add column ${column} to ${table}`);
  - File: `scripts/schema-health-check.ts:256`
- [ ] **NOTE** (low): `${label}: ${r.code===0?"OK":"FAIL"}\n${r.out.trim()}`}; };
  - File: `scripts/agents/cadence_orchestrator.ts:12`
- [ ] **NOTE** (low): "Backfill optional (configure /ops/cadence.json)."};
  - File: `scripts/agents/cadence_orchestrator.ts:24`
- [ ] **NOTE** (low): `Unknown task "${t}" skipped.`};
  - File: `scripts/agents/cadence_orchestrator.ts:25`
- [ ] **NOTE** (low): Actual files remain in place. Review and manually move if needed.');
  - File: `scripts/archive-non-core-features.ts:93`
- [ ] **NOTE** (low): In real scenario, create user via Supabase Auth
  - File: `scripts/demo-privacy.ts:29`
- [ ] **NOTE** (low): This script requires a tool like sharp or jimp to convert SVG to PNG
  - File: `scripts/generate-icons.ts:11`
- [ ] **NOTE** (low): In real implementation, would check actual env vars
  - File: `scripts/master-omega-prime.ts:355`
- [ ] **NOTE** (low): We'd need to join with user activations to get actual rates
  - File: `scripts/weekly-activation-review.ts:118`

### Package: server

**Effort**: 15 story points
**Items**: 12

- [ ] **TODO** (medium): Fetch actual metric value from analytics
  - File: `packages/server/src/experiments/service.ts:267`
- [ ] **TODO** (medium): Send rejection email to partner
  - File: `packages/server/src/routes/admin/moderation.ts:285`
- [ ] **TODO** (medium): Integrate with email service
  - File: `packages/server/src/routes/privacy.dsar.ts:78`
- [ ] **NOTE** (low): This would need proper filtering implementation
  - File: `packages/server/src/audit/index.ts:223`
- [ ] **NOTE** (low): 'Message content not included per privacy policy. Only metadata exported.',
  - File: `packages/server/src/jobs/dsarExport.ts:125`
- [ ] **NOTE** (low): 'Analytics events exported separately in events.json',
  - File: `packages/server/src/jobs/dsarExport.ts:131`
- [ ] **NOTE** (low): 'Consent records exported in consents.json',
  - File: `packages/server/src/jobs/dsarExport.ts:137`
- [ ] **NOTE** (low): In production, you'd add a `deleted_at` column and set it instead
  - File: `packages/server/src/jobs/erasureRunner.ts:103`
- [ ] **NOTE** (low): Don't delete user record itself - anonymize instead
  - File: `packages/server/src/jobs/erasureRunner.ts:131`
- [ ] **NOTE** (low): Database connection needed for query killing and migration rollback
  - File: `packages/server/src/jobs/selfHeal.ts:189`
- [ ] **NOTE** (low): In production, this would query Prometheus for actual metrics
  - File: `packages/server/src/observability/slo.ts:163`
- [ ] **NOTE** (low): In real test, partner would need stripe_connect_id
  - File: `packages/server/src/testing/partner.spec.ts:169`

### Package: utils

**Effort**: 7 story points
**Items**: 7

- [ ] **NOTE** (low): This depends on implementation, adjust if needed
  - File: `packages/utils/src/__tests__/cn.test.ts:27`
- [ ] **NOTE** (low): This test might not work in Node environment
  - File: `packages/utils/src/__tests__/device.test.ts:26`
- [ ] **NOTE** (low): isIOS is a const, so it's evaluated at module load time
  - File: `packages/utils/src/__tests__/device.test.ts:38`
- [ ] **NOTE** (low): as isIOS
  - File: `packages/utils/src/__tests__/device.test.ts:50`
- [ ] **NOTE** (low): This depends on actual device detection
  - File: `packages/utils/src/__tests__/device.test.ts:69`
- [ ] **NOTE** (low): React Native theme sync would be handled by the native app
  - File: `packages/utils/src/hooks.js:124`
- [ ] **NOTE** (low): React Native theme sync would be handled by the native app
  - File: `packages/utils/src/hooks.ts:152`

### App: community-portal

**Effort**: 1 story points
**Items**: 1

- [ ] **NOTE** (low): This file should not be edited
  - File: `apps/community-portal/next-env.d.ts:5`


## Priority Breakdown

- **High Priority**: 2 items
- **Medium Priority**: 29 items
- **Low Priority**: 44 items

## Next Steps

1. Review high-priority items and create GitHub issues
2. Assign epics to team members
3. Estimate sprint capacity and select items for next sprint
4. Update this roadmap weekly
