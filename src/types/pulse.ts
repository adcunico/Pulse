export type PulseConfig = {
  id: string
  owner_id: string
  name: string
  github_owner: string
  github_repo: string
  github_token: string
  created_at: string
}

export type BugSeverity = 'critical' | 'high' | 'medium' | 'low'
export type BugStatus = 'open' | 'in_progress' | 'resolved'
export type BugSource = 'manual' | 'error_tracker' | 'github_issue'
export type AnalysisStatus = 'pending' | 'analysing' | 'complete' | 'failed'
export type AnalysisConfidence = 'high' | 'medium' | 'low'

export type Bug = {
  id: string
  owner_id: string
  title: string
  description: string | null
  module: string | null
  severity: BugSeverity
  status: BugStatus
  source: BugSource
  github_issue_number: number | null
  github_issue_url: string | null
  error_signature: string | null
  error_count: number
  error_stack: string | null
  analysis_status: AnalysisStatus | null
  analysis_confidence: AnalysisConfidence | null
  analysis_root_cause: string | null
  analysis_diff: string | null
  analysis_commit_sha: string | null
  analysis_commit_message: string | null
  analysis_triggered_by: 'manual' | 'auto_new_error' | 'auto_spike' | 'auto_deploy' | null
  analysed_at: string | null
  auto_detected: boolean
  first_seen_at: string
  last_seen_at: string
  resolved_at: string | null
  discarded_at: string | null
  is_regression: boolean
  regressed_from_bug_id: string | null
  regressed_from_resolved_at: string | null
}

export type Commit = {
  id: string
  owner_id: string
  sha: string
  message: string | null
  type: string | null
  module: string | null
  author: string | null
  committed_at: string | null
  files_changed: string[] | null
}

export type DetectionConfig = {
  owner_id: string
  auto_analyse_new_errors: boolean
  auto_analyse_spikes: boolean
  spike_threshold: number
  spike_window_minutes: number
  min_severity_for_auto: BugSeverity
  daily_error_budget: number
  weekly_error_budget: number
  monthly_error_budget: number
}

export type HealthScore = {
  score: number
  trend: 'up' | 'down' | 'stable'
  breakdown: {
    error_rate: number
    resolution_speed: number
    recurring_ratio: number
    commit_quality: number
  }
}

export type SprintItem = {
  id: string
  bug_id: string | null
  title: string
  type: 'bug' | 'feature'
  estimated_hours: number | null
  status: 'todo' | 'in_progress' | 'done'
  priority: number
}
