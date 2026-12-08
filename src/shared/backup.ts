export interface BackupCounts { parcels: number; cards: number; reviews: number }
export interface BackupPreview { token: string; path: string; counts: BackupCounts; exportedAt: number }
export interface BackupResult { path: string; counts: BackupCounts; restartRequired?: boolean }
