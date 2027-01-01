import { expect, it } from 'vitest'
import {
  BadgeCheck, BedDouble, BriefcaseBusiness, Building2, Car, CircleDollarSign, ConciergeBell,
  Dumbbell, GraduationCap, HardHat, Headset, House, Landmark, Laptop, MessageSquareText,
  Scissors, ShieldCheck, ShoppingBag, Sparkles, Stethoscope, Truck, Utensils,
} from 'lucide-react'
import { resolveCategoryIcon } from './categoryIcon'

it.each([
  ['patientCare', Stethoscope], ['construction_site', HardHat], ['Food-Experience', Utensils],
  ['HOTEL Rooms', BedDouble], ['school.education', GraduationCap], ['vehicleService', Car],
  ['Retail Shopping', ShoppingBag], ['financial_advice', Landmark], ['RealEstate', House],
  ['logistics', Truck], ['software usability', Laptop], ['gym_equipment', Dumbbell],
  ['Salon & Beauty', Scissors], ['professional-services', BriefcaseBusiness],
  ['product_quality', BadgeCheck], ['service', ConciergeBell], ['pricing', CircleDollarSign],
  ['siteSafety', ShieldCheck], ['room_cleanliness', Sparkles], ['facilities', Building2],
  ['delivery speed', Truck], ['CUSTOMER_support', Headset],
] as const)('resolves %s', (id, expected) => {
  expect(resolveCategoryIcon(id)).toBe(expected)
})

it('prefers exact identifiers, then exact names, then whole keywords in either field', () => {
  expect(resolveCategoryIcon('real_estate', 'Pricing')).toBe(House)
  expect(resolveCategoryIcon('vehicle_quality', 'Customer Service')).toBe(Headset)
  expect(resolveCategoryIcon('custom_42', '  After-Sales CUSTOMER Support  ')).toBe(Headset)
  expect(resolveCategoryIcon('siteSafetyChecks', 'General')).toBe(ShieldCheck)
})

it.each(['', 'unmapped_topic', 'appreciation', 'carpet', 'workspace', '__proto__'])('uses a generic icon for "%s"', id => {
  expect(resolveCategoryIcon(id, 'Other')).toBe(MessageSquareText)
})
