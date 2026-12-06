import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { getApiAuthSession } from '@/utils/supabase/apiAuth';

/**
 * POST /api/razorpay/verify-payment
 * Verifies Razorpay HMAC SHA256 payment signature and returns subscription confirmation.
 */
export async function POST(req) {
  try {
    const session = await getApiAuthSession();
    if (!session.authenticated) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      planId,
      billingCycle = 'annual',
      userEmail,
    } = body;

    if (!razorpay_order_id || !razorpay_payment_id) {
      return NextResponse.json({ success: false, error: 'Missing payment identifiers' }, { status: 400 });
    }

    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    const isDevSandboxAllowed = !keySecret && process.env.NODE_ENV !== 'production';

    if (!keySecret && !isDevSandboxAllowed) {
      return NextResponse.json(
        { success: false, error: 'Payment gateway secret is not configured.' },
        { status: 500 }
      );
    }

    // Always verify HMAC-SHA256 signature when secret is configured (never trust client isSandbox flag)
    if (keySecret) {
      if (!razorpay_signature || typeof razorpay_signature !== 'string') {
        return NextResponse.json(
          { success: false, error: 'Missing cryptographic payment signature.' },
          { status: 400 }
        );
      }

      const generatedSignature = crypto
        .createHmac('sha256', keySecret)
        .update(`${razorpay_order_id}|${razorpay_payment_id}`)
        .digest('hex');

      const sigBuf = Buffer.from(razorpay_signature, 'utf8');
      const genBuf = Buffer.from(generatedSignature, 'utf8');

      if (sigBuf.length !== genBuf.length || !crypto.timingSafeEqual(sigBuf, genBuf)) {
        return NextResponse.json(
          { success: false, error: 'Cryptographic signature mismatch. Payment could not be verified.' },
          { status: 400 }
        );
      }
    }

    // Calculate subscription validity (1 month or 1 year)
    const now = new Date();
    const expiresAt = new Date(now);
    if (billingCycle === 'annual') {
      expiresAt.setFullYear(now.getFullYear() + 1);
    } else {
      expiresAt.setMonth(now.getMonth() + 1);
    }

    const subscription = {
      planId: planId || 'pro',
      status: 'active',
      orderId: razorpay_order_id,
      paymentId: razorpay_payment_id,
      billingCycle,
      userEmail: userEmail || 'candidate@prepsmart.ai',
      activatedAt: now.toISOString(),
      expiresAt: expiresAt.toISOString(),
    };

    return NextResponse.json({
      success: true,
      verified: true,
      planId: planId || 'pro',
      subscription,
      message: 'Payment verified and subscription activated successfully!',
    });
  } catch (error) {
    console.error('Error verifying Razorpay payment:', error);
    return NextResponse.json({ success: false, error: error.message || 'Verification error' }, { status: 500 });
  }
}
