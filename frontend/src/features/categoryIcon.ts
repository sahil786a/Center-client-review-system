import {
  BadgeCheck, BedDouble, BriefcaseBusiness, Building2, Car, CircleDollarSign, Coffee,
  ConciergeBell, Dumbbell, GraduationCap, HardHat, Headset, House, Landmark, Laptop,
  MessageSquareText, Scissors, ShieldCheck, ShoppingBag, Sofa, Sparkles, Stethoscope,
  Truck, Utensils, type LucideIcon,
} from 'lucide-react'

// Use normalized aliases. Earlier groups win when several keywords match.
const groups: [LucideIcon, string[]][] = [
  [Headset, ['customer support', 'customer service', 'customer care', 'help desk', 'helpdesk', 'support']],
  [ShieldCheck, ['safety', 'security', 'safe', 'protection']],
  [Sparkles, ['cleanliness', 'cleaning', 'clean', 'hygiene', 'sanitation']],
  [Truck, ['delivery', 'shipping', 'logistics', 'transport', 'courier', 'dispatch']],
  [CircleDollarSign, ['pricing', 'price', 'prices', 'cost', 'value', 'fees', 'affordability']],
  [Building2, ['facilities', 'facility', 'amenities', 'infrastructure', 'parking']],
  [BadgeCheck, ['quality', 'workmanship', 'reliability']],
  [Stethoscope, ['healthcare', 'health care', 'medical', 'hospital', 'clinic', 'doctor', 'nursing', 'patient', 'dental', 'treatment']],
  [HardHat, ['construction', 'contractor', 'building', 'renovation', 'engineering']],
  [Coffee, ['drink', 'drinks', 'coffee', 'beverage', 'beverages', 'cafe']],
  [Utensils, ['restaurant', 'restaurants', 'food', 'dining', 'menu', 'meal', 'taste', 'cuisine']],
  [Sofa, ['ambience', 'ambiance', 'interior', 'atmosphere', 'comfort', 'decor']],
  [BedDouble, ['hotel', 'hotels', 'room', 'rooms', 'stay', 'accommodation', 'hospitality']],
  [GraduationCap, ['education', 'school', 'college', 'learning', 'teaching', 'teacher', 'faculty', 'course']],
  [Car, ['automobile', 'automotive', 'auto', 'car', 'vehicle', 'dealership', 'garage']],
  [ShoppingBag, ['retail', 'shopping', 'store', 'shop', 'checkout', 'merchandise']],
  [Landmark, ['finance', 'financial', 'bank', 'banking', 'loan', 'insurance', 'investment']],
  [House, ['real estate', 'realty', 'property', 'housing', 'apartment', 'realtor']],
  [Laptop, ['technology', 'tech', 'software', 'hardware', 'website', 'app', 'digital']],
  [Dumbbell, ['fitness', 'gym', 'workout', 'trainer', 'yoga', 'exercise']],
  [Scissors, ['beauty', 'salon', 'spa', 'hair', 'haircut', 'makeup', 'skincare']],
  [BriefcaseBusiness, ['professional services', 'consulting', 'consultation', 'legal', 'accounting', 'professionalism']],
  [ConciergeBell, ['service', 'services', 'staff', 'assistance']],
]

const exact = new Map(groups.flatMap(([icon, aliases]) => aliases.map(alias => [alias, icon] as const)))

function normalize(value: string) {
  return value.normalize('NFKC')
    .replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1 $2')
    .replace(/([\p{Ll}\d])(\p{Lu})/gu, '$1 $2')
    .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

export function resolveCategoryIcon(categoryId: string, displayName = ''): LucideIcon {
  const id = normalize(categoryId)
  const name = normalize(displayName)
  const match = exact.get(id) ?? exact.get(name)
  if (match) return match

  const fields = [` ${id} `, ` ${name} `]
  return groups.find(([, aliases]) =>
    aliases.some(alias => fields.some(field => field.includes(` ${alias} `))),
  )?.[0] ?? MessageSquareText
}
