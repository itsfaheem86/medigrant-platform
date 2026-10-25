-- A Pro signup stays incomplete until Stripe confirms the first payment.
ALTER TYPE "SubscriptionStatus" ADD VALUE 'incomplete';
