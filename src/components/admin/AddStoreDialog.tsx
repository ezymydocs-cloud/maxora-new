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

export default function AddStoreDialog({ children }: { children: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const [step, setStep] = useState<'form' | 'otp' | 'success'>('form');
  const [isCreating, setIsCreating] = useState(false);
  const { toast } = useToast();
  const { signup, isSuperAdmin } = useSupabaseAuth();
  const { sendOTP, verifyOTP, isLoading, countdown, resetOTPState } = useOTP();

  const [formData, setFormData] = useState({
    storeName: '',
    ownerEmail: '',
    phone: '',
    password: '',
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (formData.phone.length < 10) {
      toast({ title: 'Invalid Phone', description: 'Please enter a valid 10-digit mobile number.', variant: 'destructive' });
      return;
    }

    setIsCreating(true);
    try {
      const { data: owner } = await supabase.from('customers').select('id').eq('owner_email', formData.ownerEmail).maybeSingle();
      if (!owner) throw new Error('Owner not found');

      const storeEmail = `store_${formData.phone.replace('+91','')}@pos.local`;
      const { error: signupError } = await signup(storeEmail, formData.password, formData.storeName);
      if (signupError) throw new Error(signupError);

      const { error: storeError } = await supabase.from('stores').insert({
        customer_id: owner.id,
        store_name: formData.storeName,
        phone: formData.phone,
        password: formData.password,
        is_active: isSuperAdmin(),
      });
      if (storeError) throw new Error(storeError.message);

      setStep('success');
      toast({ title: 'Success', description: 'Store account created successfully!' });
      
      setTimeout(() => {
        setIsOpen(false);
        setStep('form');
        setFormData({ storeName: '', ownerEmail: '', phone: '', password: '' });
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
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>Add New Store</DialogTitle>
          <DialogDescription>
            Create a branch store for an existing merchant. An OTP will be sent to the store's mobile.
          </DialogDescription>
        </DialogHeader>

        {step === 'form' && (
          <form onSubmit={handleSubmit} className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Store Name *</Label>
              <Input required value={formData.storeName} onChange={e => setFormData({ ...formData, storeName: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label>Merchant Owner Email *</Label>
              <Input type="email" required value={formData.ownerEmail} onChange={e => setFormData({ ...formData, ownerEmail: e.target.value })} placeholder="owner@business.com" />
            </div>
            <div className="space-y-2">
              <Label>Store Mobile Number (10 digits) *</Label>
              <Input type="tel" pattern="[6-9][0-9]{9}" required value={formData.phone} onChange={e => setFormData({ ...formData, phone: e.target.value })} placeholder="9876543210" />
            </div>
            <div className="space-y-2">
              <Label>Temporary Password *</Label>
              <Input type="password" required minLength={6} value={formData.password} onChange={e => setFormData({ ...formData, password: e.target.value })} />
            </div>
            <div className="flex justify-end pt-4">
              <Button type="submit" disabled={isCreating}>
                {isCreating ? 'Creating Store...' : 'Create Store'}
              </Button>
            </div>
          </form>
        )}

        {step === 'success' && (
          <div className="py-8 text-center text-green-600">
            <h3 className="text-xl font-bold mb-2">Store Created!</h3>
            <p className="text-sm text-gray-500">The store is now linked to {formData.ownerEmail}.</p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
