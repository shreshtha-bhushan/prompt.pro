'use client';

import Script from 'next/script';
import { useEffect, useRef, useState } from 'react';
import { trackEvent } from '@/lib/posthog';

interface WhopCheckout {
  create(element: 'checkout'): { mount(target: HTMLElement): void };
  destroy(): void;
}

declare global {
  interface Window {
    WhopElements?: (options: {
      environment: 'production' | 'sandbox';
      appearance: { theme: { appearance: 'dark' } };
    }) => {
      checkout: {
        create(options: {
          plan: string;
          metadata: Record<string, string>;
          returnUrl: string;
          onComplete: () => void;
        }): WhopCheckout;
      };
    };
  }
}

interface CheckoutEmbedProps {
  /** Whop plan ID (plan_...). A product ID does not work here. */
  planId: string;
  /** What is counted when the checkout opens */
  tier: string;
  period: 'monthly' | 'annual';
  /** Clerk user ID. Whop copies it onto the payment, and the webhook upgrades this user. */
  userId: string;
  sandbox: boolean;
}

/** Whop's embedded checkout: https://docs.whop.com/developer/guides/embed-checkout */
export function CheckoutEmbed({ planId, tier, period, userId, sandbox }: CheckoutEmbedProps) {
  const container = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!ready || !container.current) return;
    let checkout: WhopCheckout | undefined;
    try {
      if (!window.WhopElements) throw new Error('WhopElements is missing');
      checkout = window
        .WhopElements({
          environment: sandbox ? 'sandbox' : 'production',
          // Without this Whop follows the device's theme, and dark text on our dark card is unreadable
          appearance: { theme: { appearance: 'dark' } },
        })
        .checkout.create({
          plan: planId,
          metadata: { clerk_user_id: userId },
          returnUrl: `${window.location.origin}/dashboard/billing`,
          // Whop would otherwise send new buyers to its own email-code page and leave them there
          onComplete: () => window.location.assign('/dashboard/billing?status=succeeded'),
        });
      checkout.create('checkout').mount(container.current);
      trackEvent('checkout_started', { tier, billing_period: period });
    } catch (err) {
      console.error('[CheckoutEmbed] Whop checkout did not start:', err);
      setFailed(true);
    }
    return () => checkout?.destroy();
  }, [ready, planId, tier, period, userId, sandbox]);

  return (
    <>
      <Script
        src="https://cdn.whop.com/elements/amber/elements.js"
        data-whop-elements=""
        onReady={() => setReady(true)}
        onError={() => setFailed(true)}
      />
      {failed ? (
        <p role="alert" className="py-8 text-center text-[13px] text-white/60">
          Checkout couldn&apos;t load. Turn off any ad blocker for this page, then reload it.
        </p>
      ) : (
        <div ref={container} style={{ minHeight: 320 }} />
      )}
    </>
  );
}
