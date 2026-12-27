/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as assert from 'node:assert/strict';
import { entities } from 'misskey-js';
import {
	beforeEach,
	beforeAll,
	afterAll,
	describe,
	expect,
	test,
} from 'vitest';
import {
	api,
	captureWebhook,
	randomString,
	role,
	signup,
	startJobQueue,
	UserToken,
	WEBHOOK_HOST,
} from '../../utils.js';
import type { SystemWebhookDeliverQueue } from '@/core/QueueModule.js';
import type { INestApplicationContext } from '@nestjs/common';

describe('[シナリオ] ユーザ通報', () => {
	let queue: INestApplicationContext;
	let admin: entities.SignupResponse;
	let alice: entities.SignupResponse;
	let bob: entities.SignupResponse;

	async function createSystemWebhook(args?: Partial<entities.AdminSystemWebhookCreateRequest>, credential?: UserToken): Promise<entities.AdminSystemWebhookCreateResponse> {
		const res = await api(
			'admin/system-webhook/create',
			{
				isActive: true,
				name: randomString(),
				on: ['abuseReport'],
				url: WEBHOOK_HOST,
				secret: randomString(),
				...args,
			},
			credential ?? admin,
		);
		expect(res.status).toBe(200);
		return res.body;
	}

	async function createAbuseReportNotificationRecipient(args?: Partial<entities.AdminAbuseReportNotificationRecipientCreateRequest>, credential?: UserToken): Promise<entities.AdminAbuseReportNotificationRecipientCreateResponse> {
		const res = await api(
			'admin/abuse-report/notification-recipient/create',
			{
				isActive: true,
				name: randomString(),
				method: 'webhook',
				...args,
			},
			credential ?? admin,
		);
		expect(res.status).toBe(200);
		return res.body;
	}

	async function createAbuseReport(args?: Partial<entities.UsersReportAbuseRequest>, credential?: UserToken): Promise<void> {
		const res = await api(
			'users/report-abuse',
			{
				userId: alice.id,
				comment: randomString(),
				...args,
			},
			credential ?? admin,
		);
		expect(res.status).toBe(204);
	}

	async function resolveAbuseReport(args?: Partial<entities.AdminResolveAbuseUserReportRequest>, credential?: UserToken): Promise<void> {
		const res = await api(
			'admin/resolve-abuse-user-report',
			{
				reportId: admin.id,
				...args,
			},
			credential ?? admin,
		);
		expect(res.status).toBe(204);
	}

	beforeAll(async () => {
		queue = await startJobQueue();
		admin = await signup({ username: 'admin' });
		alice = await signup({ username: 'alice' });
		bob = await signup({ username: 'bob' });

		await role(admin, { isAdministrator: true });
	}, 1000 * 60 * 2);

	afterAll(async () => {
		await queue.close();
	});

	// -------------------------------------------------------------------------------------------

	describe('SystemWebhook', () => {
		beforeEach(async () => {
			const webhooks = await api('admin/system-webhook/list', {}, admin);
			for (const webhook of webhooks.body) {
				await api('admin/system-webhook/delete', { id: webhook.id }, admin);
			}
		});

		test('通報だけを購読すると通報時に通知され、解決時には配送されない', async () => {
			const webhook = await createSystemWebhook({
				on: ['abuseReport'],
				isActive: true,
			});
			await createAbuseReportNotificationRecipient({ systemWebhookId: webhook.id });

			// 通報(bob -> alice)
			const abuse = {
				userId: alice.id,
				comment: randomString(),
			};
			const webhookBody = await captureWebhook(async () => {
				await createAbuseReport(abuse, bob);
			});

			expect(webhookBody.hookId).toBe(webhook.id);
			expect(webhookBody.type).toBe('abuseReport');
			expect(webhookBody.body.targetUserId).toBe(alice.id);
			expect(webhookBody.body.reporterId).toBe(bob.id);
			expect(webhookBody.body.comment).toBe(abuse.comment);

			await resolveAbuseReport({ reportId: webhookBody.body.id }, admin);
			const deliveries = queue.get<SystemWebhookDeliverQueue>('queue:systemWebhookDeliver');
			const jobs = await deliveries.getJobs();
			expect(jobs.some(({ data }) => data.type === 'abuseReportResolved' && 'id' in data.content && data.content.id === webhookBody.body.id)).toBe(false);
		});

		test('通報を受けた -> abuseReportが送出される -> 解決 -> abuseReportResolvedが送出される', async () => {
			const webhook = await createSystemWebhook({
				on: ['abuseReport', 'abuseReportResolved'],
				isActive: true,
			});
			await createAbuseReportNotificationRecipient({ systemWebhookId: webhook.id });

			// 通報(bob -> alice)
			const abuse = {
				userId: alice.id,
				comment: randomString(),
			};
			const webhookBody1 = await captureWebhook(async () => {
				await createAbuseReport(abuse, bob);
			});

			expect(webhookBody1.hookId).toBe(webhook.id);
			expect(webhookBody1.type).toBe('abuseReport');
			expect(webhookBody1.body.targetUserId).toBe(alice.id);
			expect(webhookBody1.body.reporterId).toBe(bob.id);
			expect(webhookBody1.body.assigneeId).toBeNull();
			expect(webhookBody1.body.resolved).toBe(false);
			expect(webhookBody1.body.comment).toBe(abuse.comment);

			// 解決
			const webhookBody2 = await captureWebhook(async () => {
				await resolveAbuseReport({
					reportId: webhookBody1.body.id,
				}, admin);
			});

			expect(webhookBody2.hookId).toBe(webhook.id);
			expect(webhookBody2.type).toBe('abuseReportResolved');
			expect(webhookBody2.body.id).toBe(webhookBody1.body.id);
			expect(webhookBody2.body.targetUserId).toBe(alice.id);
			expect(webhookBody2.body.reporterId).toBe(bob.id);
			expect(webhookBody2.body.assigneeId).toBe(admin.id);
			expect(webhookBody2.body.resolved).toBe(true);
			expect(webhookBody2.body.comment).toBe(abuse.comment);
		});

		test('通報時に配送先がなくても管理者が通報を取得でき、解決時に通知される', async () => {
			const webhook = await createSystemWebhook({ on: ['abuseReportResolved'] });
			await createAbuseReportNotificationRecipient({ systemWebhookId: webhook.id });

			const comment = randomString();
			await createAbuseReport({ comment }, bob);
			const reports = await api('admin/abuse-user-reports', {}, admin);
			expect(reports.status).toBe(200);
			const report = reports.body.find(item => item.comment === comment);
			assert.ok(report);

			const deliveries = queue.get<SystemWebhookDeliverQueue>('queue:systemWebhookDeliver');
			const jobs = await deliveries.getJobs();
			expect(jobs.some(({ data }) => data.type === 'abuseReport' && 'id' in data.content && data.content.id === report.id)).toBe(false);

			const body = await captureWebhook(() => resolveAbuseReport({ reportId: report.id }, admin));
			expect(body.hookId).toBe(webhook.id);
			expect(body.type).toBe('abuseReportResolved');
			expect(body.body.id).toBe(report.id);
			expect(body.body.resolved).toBe(true);
		});

		test('通報と解決で購読イベント、Webhookと通知設定の有効状態に応じて配送先が切り替わる', async () => {
			const both: entities.AdminSystemWebhookCreateRequest['on'] = ['abuseReport', 'abuseReportResolved'];
			const unsubscribed = await createSystemWebhook({ on: [] });
			const inactive = await createSystemWebhook({ on: both, isActive: false });
			const disabledRecipient = await createSystemWebhook({ on: both });
			const reportOnly = await createSystemWebhook({ on: ['abuseReport'] });
			const resolvedOnly = await createSystemWebhook({ on: ['abuseReportResolved'] });

			for (const webhook of [unsubscribed, inactive, reportOnly, resolvedOnly]) {
				await createAbuseReportNotificationRecipient({ systemWebhookId: webhook.id });
			}
			await createAbuseReportNotificationRecipient({ systemWebhookId: disabledRecipient.id, isActive: false });

			// 通報(bob -> alice)
			const abuse = {
				userId: alice.id,
				comment: randomString(),
			};
			const webhookBody1 = await captureWebhook(async () => {
				await createAbuseReport(abuse, bob);
			});

			expect(webhookBody1.hookId).toBe(reportOnly.id);
			expect(webhookBody1.type).toBe('abuseReport');
			expect(webhookBody1.body.targetUserId).toBe(alice.id);
			expect(webhookBody1.body.reporterId).toBe(bob.id);
			expect(webhookBody1.body.assigneeId).toBeNull();
			expect(webhookBody1.body.resolved).toBe(false);
			expect(webhookBody1.body.comment).toBe(abuse.comment);

			// 解決
			const webhookBody2 = await captureWebhook(async () => {
				await resolveAbuseReport({
					reportId: webhookBody1.body.id,
				}, admin);
			});

			expect(webhookBody2.hookId).toBe(resolvedOnly.id);
			expect(webhookBody2.type).toBe('abuseReportResolved');
			expect(webhookBody2.body.id).toBe(webhookBody1.body.id);
			expect(webhookBody2.body.targetUserId).toBe(alice.id);
			expect(webhookBody2.body.reporterId).toBe(bob.id);
			expect(webhookBody2.body.assigneeId).toBe(admin.id);
			expect(webhookBody2.body.resolved).toBe(true);
			expect(webhookBody2.body.comment).toBe(abuse.comment);

			// 通報・解決APIはキュー追加を待つ。配送済みを含め、この通報の全配送先を照合する。
			const deliveries = queue.get<SystemWebhookDeliverQueue>('queue:systemWebhookDeliver');
			const jobs = await deliveries.getJobs();
			const routes = jobs
				.filter(({ data }) => data.type === 'abuseReport' || data.type === 'abuseReportResolved')
				.filter(({ data }) => 'id' in data.content && data.content.id === webhookBody1.body.id)
				.map(({ data }) => [data.type, data.webhookId]);
			expect(routes).toHaveLength(2);
			expect(routes).toEqual(expect.arrayContaining([
				['abuseReport', reportOnly.id],
				['abuseReportResolved', resolvedOnly.id],
			]));
		});
	});
});
