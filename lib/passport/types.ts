export type PassportBadgeCategory = 'academic' | 'professional'

export type PassportBadgeView = {
  id: string
  key: string
  title: string
  description: string | null
  category: string
  imageUrl: string | null
  earned: boolean
  awardedAt: string | null
  progress: number | null
}

export type PassportRewardView = {
  key: string
  title: string
  description: string | null
  kind: string
  isActive: boolean
  status: 'pending' | 'locked' | 'unlocked'
  unlockedAt: string | null
}

export type PassportMePayload = {
  motusName: string | null
  publicBadges: boolean
  hasPublicProfile: boolean
  publicProfileUrl: string | null
  summary: {
    earned: number
    total: number
  }
  badges: PassportBadgeView[]
  rewards: PassportRewardView[]
}

export type PublicPassportBadge = {
  id: string
  key: string
  title: string
  description: string | null
  category: string
  imageUrl: string | null
  awardedAt: string
}

export type PublicPassport = {
  public: boolean
  badges: PublicPassportBadge[]
}
