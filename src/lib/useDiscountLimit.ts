import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/database';
import { getStoredUser } from './auth';
import { discountLimitFor } from './discounts';

/** Descuento máximo (%) que puede aplicar el usuario logueado. */
export function useDiscountLimit(): number {
  const config = useLiveQuery(() => db.loyaltyConfig.get('global'), []);
  return discountLimitFor(getStoredUser()?.role, config?.staffDiscountLimits);
}
