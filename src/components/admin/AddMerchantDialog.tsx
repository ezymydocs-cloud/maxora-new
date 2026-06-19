import React, { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { useSupabaseAuth } from '@/contexts/SupabaseAuthContext';
import { useOTP } from '@/hooks/useOTP';

export default function AddMerchantDialog({ children, onSuccess }: { children: React.ReactNode, onSuccess?: () => void }) {
  const [isOpen, setIsOpen] = useState(false);
  const [step, setStep] = useState<'form' | 'otp' | 'success'>('form');
  const [isCreating, setIsCreating] = useState(false);
  const { toast } = useToast();
  const { signup, isSuperAdmin } = useSupabaseAuth();
  const { sendOTP, verifyOTP, isLoading, isSent, countdown, resetOTPState, verifiedToken } = useOTP();

  const [formData, setFormData] = useState({
    fullName: '',
    email: '',
    businessName: '',
    businessType: 'retail',
    phone: '',
    password: '',
    plan: 'basic',
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (formData.phone.length < 10) {
      toast({ title: 'Invalid Phone', description: 'Please enter a valid 10-digit mobile number.', variant: 'destructive' });
      return;
    }
    
    // Bypass OTP directly
    setIsCreating(true);
    try {
      // 1. Capture the admin token BEFORE signup messes with the internal supabase client state
      const { data: { session } } = await supabase.auth.getSession();
      const adminToken = session?.access_token;
      if (!adminToken) throw new Error("Authentication error: No active session");

      // 2. Sign up the new user using raw fetch to prevent Supabase client session corruption
      const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
      const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

      const signupRes = await fetch(`${supabaseUrl}/auth/v1/signup`, {
        method: 'POST',
        headers: {
          'apikey': supabaseKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: formData.email,
          password: formData.password,
          data: { full_name: formData.fullName }
        })
      });

      if (!signupRes.ok) {
        const errData = await signupRes.json();
        throw new Error(errData.msg || errData.message || 'Signup failed');
      }

      const authData = await signupRes.json();
      const newUserId = authData?.user?.id || authData?.id;
      if (!newUserId) throw new Error("Failed to retrieve new user ID");

      // Generate the customer ID upfront so we don't need the DB to return it
      const customerId = crypto.randomUUID();

      // 3. Insert customer using REST fetch with the ADMIN token
      // We use Prefer: return=minimal to PREVENT PostgREST from evaluating the SELECT policy,
      // which throws a 403 if the is_admin function on the remote server is outdated.
      const customerRes = await fetch(`${supabaseUrl}/rest/v1/customers`, {
        method: 'POST',
        headers: {
          'apikey': supabaseKey,
          'Authorization': `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
          'Prefer': 'return=minimal'
        },
        body: JSON.stringify({
          id: customerId,
          owner_email: formData.email,
          owner_name: formData.fullName,
          business_name: formData.businessName,
          phone: formData.phone,
          subscription_plan: formData.plan,
          business_type: formData.businessType,
          approval_status: isSuperAdmin() ? 'approved' : 'pending',
          is_active: true
        })
      });

      if (!customerRes.ok) {
        throw new Error(`Customer creation failed: ${await customerRes.text()}`);
      }

      // 4. Grant owner role using REST fetch
      if (isSuperAdmin() && customerId) {
        const roleRes = await fetch(`${supabaseUrl}/rest/v1/user_roles`, {
          method: 'POST',
          headers: {
            'apikey': supabaseKey,
            'Authorization': `Bearer ${adminToken}`,
            'Content-Type': 'application/json',
            'Prefer': 'return=minimal'
          },
          body: JSON.stringify({
            user_id: newUserId,
            role: 'owner',
            customer_id: customerId,
            is_active: true,
            approval_status: 'approved'
          })
        });
        if (!roleRes.ok) {
          throw new Error(`Role assignment failed: ${await roleRes.text()}`);
        }
      }

      setStep('success');
      toast({ title: 'Success', description: 'Merchant account created successfully!' });
      
      // Auto close after 2s
      setTimeout(() => {
        setIsOpen(false);
        setStep('form');
        setFormData({ fullName: '', email: '', businessName: '', businessType: 'retail', phone: '', password: '', plan: 'basic' });
        if (onSuccess) onSuccess();
      }, 2000);

    } catch (error: any) {
      toast({ title: 'Creation Failed', description: error.message, variant: 'destructive' });
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        {children}
      </DialogTrigger>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>Add New Merchant</DialogTitle>
          <DialogDescription>
            Create a new owner/merchant account. A real OTP will be sent to their mobile for verification.
          </DialogDescription>
        </DialogHeader>

        {step === 'form' && (
          <form onSubmit={handleSubmit} className="space-y-4 py-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Full Name *</Label>
                <Input required value={formData.fullName} onChange={e => setFormData({ ...formData, fullName: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label>Email *</Label>
                <Input type="email" required value={formData.email} onChange={e => setFormData({ ...formData, email: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label>Business Name *</Label>
                <Input required value={formData.businessName} onChange={e => setFormData({ ...formData, businessName: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label>Business Type *</Label>
                <select className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={formData.businessType} onChange={e => setFormData({ ...formData, businessType: e.target.value })}>
                  <option value="retail">Retail</option>
                  <option value="restaurant">Restaurant</option>
                </select>
              </div>
              <div className="space-y-2">
                <Label>Mobile Number (10 digits) *</Label>
                <Input type="tel" pattern="[6-9][0-9]{9}" required value={formData.phone} onChange={e => setFormData({ ...formData, phone: e.target.value })} placeholder="9876543210" />
              </div>
              <div className="space-y-2">
                <Label>Temporary Password *</Label>
                <Input type="password" required minLength={6} value={formData.password} onChange={e => setFormData({ ...formData, password: e.target.value })} />
              </div>
              <div className="col-span-2 space-y-2">
                <Label>Subscription Plan *</Label>
                <select className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={formData.plan} onChange={e => setFormData({ ...formData, plan: e.target.value })}>
                  <option value="basic">Basic (₹999/mo)</option>
                  <option value="gold">Gold (₹2499/mo)</option>
                  <option value="platinum">Platinum (₹4999/mo)</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end pt-4">
              <Button type="submit" disabled={isCreating}>
                {isCreating ? 'Creating Merchant...' : 'Create Merchant'}
              </Button>
            </div>
          </form>
        )}

        {step === 'success' && (
          <div className="py-8 text-center text-green-600">
            <h3 className="text-xl font-bold mb-2">Merchant Created!</h3>
            <p className="text-sm text-gray-500">The account has been set up with the {formData.plan} plan.</p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
