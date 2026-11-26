import { test, expect } from '@playwright/test';

test.describe('Main Story: Hospital creates request -> Donor notified -> Donor accepts -> Request fulfills', () => {
  test('complete emergency blood request lifecycle', async ({ page }) => {
    // 1. Initial state setup
    let requestStatus = 'matching';
    let unitsConfirmed = 0;
    let notificationResponse: 'pending' | 'accepted' = 'pending';
    const revealedContacts: Array<{
      donorId: string;
      fullName: string;
      phone: string;
      bloodGroup: string;
      acceptedAt: string;
    }> = [];

    let currentUser: {
      id: string;
      email: string;
      role: 'hospital' | 'donor';
      status: 'active';
    } = {
      id: 'hosp-user-1',
      email: 'aiims@delhi.gov.in',
      role: 'hospital',
      status: 'active',
    };

    // Global auth refresh mock to keep user authenticated in memory
    await page.route('**/api/auth/refresh', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          user: currentUser,
          accessToken: 'mock-jwt-token-playwright',
        }),
      });
    });

    // Auth profile mock
    await page.route('**/api/auth/me', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          user: currentUser,
        }),
      });
    });

    await page.route('**/api/hospitals/me', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'hosp-1',
          name: 'AIIMS New Delhi',
          facilityType: 'government',
          phone: '+911126588500',
          location: {
            type: 'Point',
            coordinates: [77.209, 28.5672],
          },
          verified: true,
        }),
      });
    });

    await page.route('**/api/blood-requests', async (route) => {
      if (route.request().method() === 'POST') {
        requestStatus = 'notifying';
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({
            request: {
              _id: 'req-test-999',
              bloodGroup: 'O-',
              component: 'whole_blood',
              unitsNeeded: 1,
              unitsConfirmed: 0,
              urgency: 'critical',
              status: 'notifying',
              location: { type: 'Point', coordinates: [77.209, 28.5672] },
              neededBy: new Date(Date.now() + 4 * 3600 * 1000).toISOString(),
              createdAt: new Date().toISOString(),
            },
          }),
        });
      } else {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            items: [],
            total: 0,
            page: 1,
            totalPages: 1,
          }),
        });
      }
    });

    await page.route('**/api/blood-requests/req-test-999', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          _id: 'req-test-999',
          bloodGroup: 'O-',
          component: 'whole_blood',
          unitsNeeded: 1,
          unitsConfirmed: unitsConfirmed,
          urgency: 'critical',
          status: requestStatus,
          location: { type: 'Point', coordinates: [77.209, 28.5672] },
          neededBy: new Date(Date.now() + 4 * 3600 * 1000).toISOString(),
          createdAt: new Date().toISOString(),
          revealedContacts: revealedContacts,
        }),
      });
    });

    await page.route('**/api/blood-requests/req-test-999/live-status', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            requestId: 'req-test-999',
            status: requestStatus,
            unitsNeeded: 1,
            unitsConfirmed: unitsConfirmed,
            batchNo: 1,
            nextActionAt: null,
            counts: {
              pending: notificationResponse === 'pending' ? 1 : 0,
              accepted: notificationResponse === 'accepted' ? 1 : 0,
              declined: 0,
              expired: 0,
            },
            revealedContacts: revealedContacts,
          },
        }),
      });
    });

    // 2. Hospital creates blood request
    await page.goto('/hospital/requests/new');
    await expect(page.locator('h1')).toContainText(/Blood Requisition/i);

    // Select blood group and urgency
    await page.selectOption('select[name="bloodGroup"]', 'O-');

    // Submit the request
    const submitBtn = page.getByRole('button', { name: /Dispatch Blood Requisition/i });
    await submitBtn.click();

    // 3. Navigate to Hospital Live Status
    await page.goto('/hospital/requests/req-test-999/live');
    await expect(page.locator('body')).toContainText(/req-test-999/i);
    await expect(page.locator('body')).toContainText(/Live Requisition Dispatch/i);

    // 4. Switch context to Donor
    currentUser = {
      id: 'donor-user-1',
      email: 'rohan.sharma@example.com',
      role: 'donor',
      status: 'active',
    };

    await page.route('**/api/donors/me', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'donor-1',
          fullName: 'Rohan Sharma',
          phone: '+919876543210',
          bloodGroup: 'O-',
          isAvailable: true,
          location: { type: 'Point', coordinates: [77.21, 28.57] },
        }),
      });
    });

    await page.route('**/api/notifications', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: [
            {
              _id: 'notif-test-1',
              requestId: {
                _id: 'req-test-999',
                bloodGroup: 'O-',
                component: 'whole_blood',
                unitsNeeded: 1,
                urgency: 'critical',
              },
              batchNo: 1,
              response: notificationResponse,
              expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
              createdAt: new Date().toISOString(),
            },
          ],
        }),
      });
    });

    await page.route('**/api/notifications/notif-test-1/accept', async (route) => {
      notificationResponse = 'accepted';
      unitsConfirmed = 1;
      requestStatus = 'fulfilled';
      revealedContacts.push({
        donorId: 'donor-1',
        fullName: 'Rohan Sharma',
        phone: '+919876543210',
        bloodGroup: 'O-',
        acceptedAt: new Date().toISOString(),
      });
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          message: 'Donation request accepted successfully.',
          data: { _id: 'notif-test-1', response: 'accepted' },
        }),
      });
    });

    // 5. Donor views inbox and accepts
    await page.goto('/donor/inbox');
    await expect(page.locator('body')).toContainText(/O- Needed/i);

    const acceptBtn = page.getByRole('button', { name: /Accept & Donate/i });
    await acceptBtn.click();

    // Verify confirmation feedback
    await expect(page.locator('body')).toContainText(/Request accepted/i);

    // 6. Return to Hospital Live Status and verify fulfillment + contact reveal
    currentUser = {
      id: 'hosp-user-1',
      email: 'aiims@delhi.gov.in',
      role: 'hospital',
      status: 'active',
    };

    await page.goto('/hospital/requests/req-test-999/live');
    await expect(page.locator('body')).toContainText(/Rohan Sharma/i);
    await expect(page.locator('body')).toContainText(/\+919876543210/i);
    await expect(page.locator('body')).toContainText(/1 \/ 1 Units Confirmed/i);
  });
});
