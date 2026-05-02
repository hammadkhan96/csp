import { DatabaseSync } from "node:sqlite";
import fs from "fs";
import path from "path";
import { randomUUID } from "crypto";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dbPath = process.env.SQLITE_PATH || path.resolve(__dirname, "data.sqlite");
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
const db = new DatabaseSync(dbPath);

db.exec("pragma journal_mode = WAL;");

db.exec(`
  create table if not exists organizations (
    id text primary key,
    name text not null,
    code text not null unique,
    created_at text not null,
    updated_at text not null
  );

  create table if not exists auth_users (
    id text primary key,
    email text not null unique,
    name text not null,
    password_hash text not null,
    role text not null default 'client_user',
    org_id text,
    email_verified_at text,
    created_at text not null,
    updated_at text not null
  );

  create table if not exists auth_sessions (
    id text primary key,
    user_id text not null,
    token_hash text not null unique,
    created_at text not null,
    expires_at text not null
  );

  create table if not exists auth_tokens (
    id text primary key,
    user_id text not null,
    token_hash text not null unique,
    token_type text not null,
    created_at text not null,
    expires_at text not null,
    used_at text
  );

  create table if not exists requests (
    id text primary key,
    display_id text unique not null,
    request_id text unique not null,
    sequence_number integer unique not null,
    created_by text,
    created_by_email text,
    created_by_name text,
    title text not null,
    description text not null,
    request_type text not null,
    priority text not null,
    product_module text,
    platform text not null,
    environment text not null,
    region text,
    status text not null default 'Open',
    created_at text not null,
    updated_at text not null,
    closed_at text,
    jira_key text,
    jira_url text,
    jira_sync_status text,
    jira_last_error text,
    source text not null default 'portal',
    ai_validation_status text,
    ai_validation_reason text,
    ai_confidence real,
    ai_override_used integer not null default 0,
    ai_suggested_response text
  );

  create table if not exists request_activity (
    id text primary key,
    request_id text not null,
    created_by text,
    message text not null,
    is_internal integer not null default 0,
    created_at text not null,
    source text not null default 'portal',
    external_id text,
    external_updated_at text,
    deleted_at text
  );

  create table if not exists request_attachments (
    id text primary key,
    request_id text not null,
    file_name text not null,
    stored_name text not null,
    file_path text not null,
    content_type text,
    size_bytes integer not null default 0,
    uploaded_by text,
    created_at text not null,
    source text not null default 'portal',
    external_id text,
    external_url text
  );

  create table if not exists assistant_voice_sessions (
    id text primary key,
    created_by text,
    created_by_email text,
    created_by_name text,
    current_page text,
    user_role text,
    status text not null default 'started',
    detected_intent text,
    action_taken text,
    action_reference text,
    action_status text,
    summary text,
    source text not null default 'voice_ai',
    started_at text not null,
    ended_at text,
    metadata_json text
  );

  create table if not exists assistant_voice_transcript (
    id text primary key,
    session_id text not null,
    client_entry_id text,
    role text not null,
    content text not null,
    sequence_number integer not null,
    source text not null default 'voice_ai',
    created_at text not null
  );

  create table if not exists assistant_leads (
    id text primary key,
    session_id text,
    name text,
    email text,
    phone text,
    company text,
    interest_summary text,
    service_interest text,
    status text not null default 'new',
    source text not null default 'voice_ai',
    created_at text not null,
    updated_at text not null
  );

  create table if not exists assistant_callback_requests (
    id text primary key,
    session_id text,
    name text,
    email text,
    phone text,
    callback_reason text,
    preferred_time text,
    status text not null default 'requested',
    source text not null default 'voice_ai',
    created_at text not null,
    updated_at text not null
  );

  create table if not exists voice_call_logs (
    id text primary key,
    external_call_id text,
    source text not null default 'web',
    provider text not null default 'vapi',
    caller_name text,
    email text,
    phone text,
    company_name text,
    detected_intent text,
    transcript_json text,
    summary text,
    outcome text,
    ticket_reference text,
    lead_reference text,
    callback_reference text,
    escalation_requested integer not null default 0,
    status text not null default 'started',
    created_by text,
    metadata_json text,
    created_at text not null,
    updated_at text not null
  );

  create table if not exists voice_call_events (
    id text primary key,
    voice_call_id text not null,
    event_type text not null,
    metadata_json text,
    created_at text not null
  );
`);

const organizationCountRow = db.prepare(`select count(*) as count from organizations`).get();
if (Number(organizationCountRow?.count || 0) === 0) {
  const now = new Date().toISOString();
  const seedOrganizations = [
    { id: randomUUID(), name: "Idenfo", code: "IDENFO", created_at: now, updated_at: now },
    { id: randomUUID(), name: "Customer Portal", code: "CSP", created_at: now, updated_at: now },
  ];

  const insertSeedOrgStmt = db.prepare(`
    insert into organizations (id, name, code, created_at, updated_at)
    values (@id, @name, @code, @created_at, @updated_at)
  `);

  for (const organization of seedOrganizations) {
    insertSeedOrgStmt.run(organization);
  }
}

const requestColumns = db.prepare(`pragma table_info(requests)`).all();
if (!requestColumns.some((column) => column.name === "display_id")) {
  db.exec("alter table requests add column display_id text;");
  db.exec("update requests set display_id = request_id where display_id is null;");
}
if (!requestColumns.some((column) => column.name === "source")) {
  db.exec("alter table requests add column source text not null default 'portal';");
}
if (!requestColumns.some((column) => column.name === "ai_validation_status")) {
  db.exec("alter table requests add column ai_validation_status text;");
}
if (!requestColumns.some((column) => column.name === "ai_validation_reason")) {
  db.exec("alter table requests add column ai_validation_reason text;");
}
if (!requestColumns.some((column) => column.name === "ai_confidence")) {
  db.exec("alter table requests add column ai_confidence real;");
}
if (!requestColumns.some((column) => column.name === "ai_override_used")) {
  db.exec("alter table requests add column ai_override_used integer not null default 0;");
}
if (!requestColumns.some((column) => column.name === "ai_suggested_response")) {
  db.exec("alter table requests add column ai_suggested_response text;");
}

const requestActivityColumns = db.prepare(`pragma table_info(request_activity)`).all();
if (!requestActivityColumns.some((column) => column.name === "source")) {
  db.exec("alter table request_activity add column source text not null default 'portal';");
}
if (!requestActivityColumns.some((column) => column.name === "external_id")) {
  db.exec("alter table request_activity add column external_id text;");
}
if (!requestActivityColumns.some((column) => column.name === "external_updated_at")) {
  db.exec("alter table request_activity add column external_updated_at text;");
}
if (!requestActivityColumns.some((column) => column.name === "deleted_at")) {
  db.exec("alter table request_activity add column deleted_at text;");
}

const requestAttachmentColumns = db.prepare(`pragma table_info(request_attachments)`).all();
if (!requestAttachmentColumns.some((column) => column.name === "source")) {
  db.exec("alter table request_attachments add column source text not null default 'portal';");
}
if (!requestAttachmentColumns.some((column) => column.name === "external_id")) {
  db.exec("alter table request_attachments add column external_id text;");
}
if (!requestAttachmentColumns.some((column) => column.name === "external_url")) {
  db.exec("alter table request_attachments add column external_url text;");
}

const voiceTranscriptColumns = db.prepare(`pragma table_info(assistant_voice_transcript)`).all();
if (!voiceTranscriptColumns.some((column) => column.name === "client_entry_id")) {
  db.exec("alter table assistant_voice_transcript add column client_entry_id text;");
}

const voiceCallLogColumns = db.prepare(`pragma table_info(voice_call_logs)`).all();
if (!voiceCallLogColumns.some((column) => column.name === "external_call_id")) {
  db.exec("alter table voice_call_logs add column external_call_id text;");
}
if (!voiceCallLogColumns.some((column) => column.name === "provider")) {
  db.exec("alter table voice_call_logs add column provider text not null default 'vapi';");
}
if (!voiceCallLogColumns.some((column) => column.name === "caller_name")) {
  db.exec("alter table voice_call_logs add column caller_name text;");
}
if (!voiceCallLogColumns.some((column) => column.name === "email")) {
  db.exec("alter table voice_call_logs add column email text;");
}
if (!voiceCallLogColumns.some((column) => column.name === "phone")) {
  db.exec("alter table voice_call_logs add column phone text;");
}
if (!voiceCallLogColumns.some((column) => column.name === "company_name")) {
  db.exec("alter table voice_call_logs add column company_name text;");
}
if (!voiceCallLogColumns.some((column) => column.name === "detected_intent")) {
  db.exec("alter table voice_call_logs add column detected_intent text;");
}
if (!voiceCallLogColumns.some((column) => column.name === "transcript_json")) {
  db.exec("alter table voice_call_logs add column transcript_json text;");
}
if (!voiceCallLogColumns.some((column) => column.name === "summary")) {
  db.exec("alter table voice_call_logs add column summary text;");
}
if (!voiceCallLogColumns.some((column) => column.name === "outcome")) {
  db.exec("alter table voice_call_logs add column outcome text;");
}
if (!voiceCallLogColumns.some((column) => column.name === "ticket_reference")) {
  db.exec("alter table voice_call_logs add column ticket_reference text;");
}
if (!voiceCallLogColumns.some((column) => column.name === "lead_reference")) {
  db.exec("alter table voice_call_logs add column lead_reference text;");
}
if (!voiceCallLogColumns.some((column) => column.name === "callback_reference")) {
  db.exec("alter table voice_call_logs add column callback_reference text;");
}
if (!voiceCallLogColumns.some((column) => column.name === "escalation_requested")) {
  db.exec("alter table voice_call_logs add column escalation_requested integer not null default 0;");
}
if (!voiceCallLogColumns.some((column) => column.name === "status")) {
  db.exec("alter table voice_call_logs add column status text not null default 'started';");
}
if (!voiceCallLogColumns.some((column) => column.name === "created_by")) {
  db.exec("alter table voice_call_logs add column created_by text;");
}
if (!voiceCallLogColumns.some((column) => column.name === "metadata_json")) {
  db.exec("alter table voice_call_logs add column metadata_json text;");
}

const nextSequenceStmt = db.prepare(`
  select coalesce(max(sequence_number), 0) + 1 as next_sequence
  from requests
`);

const insertRequestStmt = db.prepare(`
  insert into requests (
    id, display_id, request_id, sequence_number, created_by, created_by_email, created_by_name,
    title, description, request_type, priority, product_module, platform, environment, region,
    status, created_at, updated_at, closed_at, jira_key, jira_url, jira_sync_status, jira_last_error, source,
    ai_validation_status, ai_validation_reason, ai_confidence, ai_override_used, ai_suggested_response
  ) values (
    @id, @display_id, @request_id, @sequence_number, @created_by, @created_by_email, @created_by_name,
    @title, @description, @request_type, @priority, @product_module, @platform, @environment, @region,
    @status, @created_at, @updated_at, @closed_at, @jira_key, @jira_url, @jira_sync_status, @jira_last_error, @source,
    @ai_validation_status, @ai_validation_reason, @ai_confidence, @ai_override_used, @ai_suggested_response
  )
`);

const listRequestsStmt = db.prepare(`
  select *
  from requests
  where (@created_by is null or created_by = @created_by)
  order by datetime(created_at) desc
`);

const getRequestByIdStmt = db.prepare(`
  select *
  from requests
  where id = @id
    and (@created_by is null or created_by = @created_by)
  limit 1
`);

const getRequestByDisplayIdStmt = db.prepare(`
  select *
  from requests
  where request_id = @request_id or display_id = @request_id
  limit 1
`);

const getRequestBySequenceStmt = db.prepare(`
  select *
  from requests
  where sequence_number = @sequence_number
  limit 1
`);

const updateRequestJiraStmt = db.prepare(`
  update requests
  set jira_key = @jira_key,
      jira_url = @jira_url,
      jira_sync_status = @jira_sync_status,
      jira_last_error = @jira_last_error,
      updated_at = @updated_at
  where id = @id
`);

const updateRequestStatusStmt = db.prepare(`
  update requests
  set status = @status,
      updated_at = @updated_at,
      closed_at = @closed_at
  where id = @id
`);

const updateRequestFromMigrationStmt = db.prepare(`
  update requests
  set created_by = @created_by,
      display_id = @display_id,
      created_by_email = @created_by_email,
      created_by_name = @created_by_name,
      title = @title,
      description = @description,
      request_type = @request_type,
      priority = @priority,
      product_module = @product_module,
      platform = @platform,
      environment = @environment,
      region = @region,
      status = @status,
      created_at = @created_at,
      updated_at = @updated_at,
      closed_at = @closed_at,
      jira_key = @jira_key,
      jira_url = @jira_url,
      jira_sync_status = @jira_sync_status,
      jira_last_error = @jira_last_error,
      source = @source,
      ai_validation_status = @ai_validation_status,
      ai_validation_reason = @ai_validation_reason,
      ai_confidence = @ai_confidence,
      ai_override_used = @ai_override_used,
      ai_suggested_response = @ai_suggested_response
  where request_id = @request_id
`);

const insertCommentStmt = db.prepare(`
  insert into request_activity (
    id, request_id, created_by, message, is_internal, created_at, source, external_id, external_updated_at, deleted_at
  )
  values (
    @id, @request_id, @created_by, @message, @is_internal, @created_at, @source, @external_id, @external_updated_at, @deleted_at
  )
`);

const listCommentsStmt = db.prepare(`
  select *
  from request_activity
  where request_id = @request_id
  order by datetime(created_at) asc
`);

const getCommentByIdStmt = db.prepare(`
  select *
  from request_activity
  where id = @id
    and request_id = @request_id
  limit 1
`);

const getCommentByExternalIdStmt = db.prepare(`
  select *
  from request_activity
  where request_id = @request_id
    and external_id = @external_id
  limit 1
`);

const updateCommentExternalLinkStmt = db.prepare(`
  update request_activity
  set external_id = @external_id,
      source = @source,
      external_updated_at = @external_updated_at,
      deleted_at = null
  where id = @id
`);

const updateCommentSyncStmt = db.prepare(`
  update request_activity
  set message = @message,
      created_by = @created_by,
      source = @source,
      external_id = @external_id,
      external_updated_at = @external_updated_at,
      deleted_at = @deleted_at
  where id = @id
`);

const insertAttachmentStmt = db.prepare(`
  insert into request_attachments (
    id, request_id, file_name, stored_name, file_path, content_type, size_bytes, uploaded_by, created_at, source, external_id, external_url
  ) values (
    @id, @request_id, @file_name, @stored_name, @file_path, @content_type, @size_bytes, @uploaded_by, @created_at, @source, @external_id, @external_url
  )
`);

const listAttachmentsStmt = db.prepare(`
  select *
  from request_attachments
  where request_id = @request_id
  order by datetime(created_at) asc, file_name asc
`);

const getAttachmentByIdStmt = db.prepare(`
  select *
  from request_attachments
  where id = @id
    and request_id = @request_id
  limit 1
`);

const getAttachmentByExternalIdStmt = db.prepare(`
  select *
  from request_attachments
  where request_id = @request_id
    and external_id = @external_id
  limit 1
`);

const updateAttachmentExternalLinkStmt = db.prepare(`
  update request_attachments
  set source = @source,
      external_id = @external_id,
      external_url = @external_url
  where id = @id
`);

const insertUserStmt = db.prepare(`
  insert into auth_users (
    id, email, name, password_hash, role, org_id, email_verified_at, created_at, updated_at
  ) values (
    @id, @email, @name, @password_hash, @role, @org_id, @email_verified_at, @created_at, @updated_at
  )
`);

const getUserByEmailStmt = db.prepare(`
  select *
  from auth_users
  where lower(email) = lower(@email)
  limit 1
`);

const getUserByIdStmt = db.prepare(`
  select *
  from auth_users
  where id = @id
  limit 1
`);

const updateUserStmt = db.prepare(`
  update auth_users
  set name = @name,
      role = @role,
      org_id = @org_id,
      email_verified_at = @email_verified_at,
      password_hash = @password_hash,
      updated_at = @updated_at
  where id = @id
`);

const updateUserProfileStmt = db.prepare(`
  update auth_users
  set name = @name,
      org_id = @org_id,
      updated_at = @updated_at
  where id = @id
`);

const insertAuthSessionStmt = db.prepare(`
  insert into auth_sessions (id, user_id, token_hash, created_at, expires_at)
  values (@id, @user_id, @token_hash, @created_at, @expires_at)
`);

const getAuthSessionByTokenHashStmt = db.prepare(`
  select s.*, u.email, u.name, u.role, u.org_id, u.email_verified_at
  from auth_sessions s
  inner join auth_users u on u.id = s.user_id
  where s.token_hash = @token_hash
  limit 1
`);

const deleteAuthSessionByTokenHashStmt = db.prepare(`
  delete from auth_sessions
  where token_hash = @token_hash
`);

const deleteAuthSessionsByUserIdStmt = db.prepare(`
  delete from auth_sessions
  where user_id = @user_id
`);

const deleteExpiredAuthSessionsStmt = db.prepare(`
  delete from auth_sessions
  where datetime(expires_at) <= datetime(@now)
`);

const insertAuthTokenStmt = db.prepare(`
  insert into auth_tokens (id, user_id, token_hash, token_type, created_at, expires_at, used_at)
  values (@id, @user_id, @token_hash, @token_type, @created_at, @expires_at, @used_at)
`);

const getAuthTokenStmt = db.prepare(`
  select t.*, u.email, u.name, u.role, u.org_id, u.email_verified_at, u.password_hash
  from auth_tokens t
  inner join auth_users u on u.id = t.user_id
  where t.token_hash = @token_hash
    and t.token_type = @token_type
  limit 1
`);

const markAuthTokenUsedStmt = db.prepare(`
  update auth_tokens
  set used_at = @used_at
  where id = @id
`);

const deleteAuthTokensForUserAndTypeStmt = db.prepare(`
  delete from auth_tokens
  where user_id = @user_id
    and token_type = @token_type
`);

const deleteExpiredAuthTokensStmt = db.prepare(`
  delete from auth_tokens
  where datetime(expires_at) <= datetime(@now)
`);

const listOrganizationsStmt = db.prepare(`
  select id, name, code
  from organizations
  order by name asc
`);

const insertVoiceSessionStmt = db.prepare(`
  insert into assistant_voice_sessions (
    id, created_by, created_by_email, created_by_name, current_page, user_role, status,
    detected_intent, action_taken, action_reference, action_status, summary, source,
    started_at, ended_at, metadata_json
  ) values (
    @id, @created_by, @created_by_email, @created_by_name, @current_page, @user_role, @status,
    @detected_intent, @action_taken, @action_reference, @action_status, @summary, @source,
    @started_at, @ended_at, @metadata_json
  )
`);

const getVoiceSessionByIdStmt = db.prepare(`
  select *
  from assistant_voice_sessions
  where id = @id
  limit 1
`);

const updateVoiceSessionStmt = db.prepare(`
  update assistant_voice_sessions
  set status = @status,
      detected_intent = @detected_intent,
      action_taken = @action_taken,
      action_reference = @action_reference,
      action_status = @action_status,
      summary = @summary,
      ended_at = @ended_at,
      metadata_json = @metadata_json
  where id = @id
`);

const nextVoiceTranscriptSequenceStmt = db.prepare(`
  select coalesce(max(sequence_number), 0) + 1 as next_sequence
  from assistant_voice_transcript
  where session_id = @session_id
`);

const insertVoiceTranscriptStmt = db.prepare(`
  insert into assistant_voice_transcript (
    id, session_id, client_entry_id, role, content, sequence_number, source, created_at
  ) values (
    @id, @session_id, @client_entry_id, @role, @content, @sequence_number, @source, @created_at
  )
`);

const getVoiceTranscriptByClientEntryIdStmt = db.prepare(`
  select *
  from assistant_voice_transcript
  where session_id = @session_id
    and client_entry_id = @client_entry_id
  limit 1
`);

const listVoiceTranscriptStmt = db.prepare(`
  select *
  from assistant_voice_transcript
  where session_id = @session_id
  order by sequence_number asc, datetime(created_at) asc
`);

const insertAssistantLeadStmt = db.prepare(`
  insert into assistant_leads (
    id, session_id, name, email, phone, company, interest_summary, service_interest,
    status, source, created_at, updated_at
  ) values (
    @id, @session_id, @name, @email, @phone, @company, @interest_summary, @service_interest,
    @status, @source, @created_at, @updated_at
  )
`);

const getAssistantLeadByIdStmt = db.prepare(`
  select *
  from assistant_leads
  where id = @id
  limit 1
`);

const insertAssistantCallbackStmt = db.prepare(`
  insert into assistant_callback_requests (
    id, session_id, name, email, phone, callback_reason, preferred_time,
    status, source, created_at, updated_at
  ) values (
    @id, @session_id, @name, @email, @phone, @callback_reason, @preferred_time,
    @status, @source, @created_at, @updated_at
  )
`);

const getAssistantCallbackByIdStmt = db.prepare(`
  select *
  from assistant_callback_requests
  where id = @id
  limit 1
`);

const countVoiceSessionsStmt = db.prepare(`
  select count(*) as count
  from assistant_voice_sessions
  where source = 'voice_ai'
`);

const countCompletedVoiceSessionsStmt = db.prepare(`
  select count(*) as count
  from assistant_voice_sessions
  where source = 'voice_ai'
    and status = 'completed'
`);

const countVoiceLeadsStmt = db.prepare(`
  select count(*) as count
  from assistant_leads
  where source = 'voice_ai'
`);

const countVoiceTicketsStmt = db.prepare(`
  select count(*) as count
  from requests
  where source = 'voice_ai'
`);

const countVoiceCallbacksStmt = db.prepare(`
  select count(*) as count
  from assistant_callback_requests
  where source = 'voice_ai'
`);

const insertVoiceCallLogStmt = db.prepare(`
  insert into voice_call_logs (
    id, external_call_id, source, provider, caller_name, email, phone, company_name,
    detected_intent, transcript_json, summary, outcome, ticket_reference, lead_reference,
    callback_reference, escalation_requested, status, created_by, metadata_json, created_at, updated_at
  ) values (
    @id, @external_call_id, @source, @provider, @caller_name, @email, @phone, @company_name,
    @detected_intent, @transcript_json, @summary, @outcome, @ticket_reference, @lead_reference,
    @callback_reference, @escalation_requested, @status, @created_by, @metadata_json, @created_at, @updated_at
  )
`);

const getVoiceCallLogByIdStmt = db.prepare(`
  select *
  from voice_call_logs
  where id = @id
  limit 1
`);

const getVoiceCallLogByExternalIdStmt = db.prepare(`
  select *
  from voice_call_logs
  where external_call_id = @external_call_id
  limit 1
`);

const updateVoiceCallLogStmt = db.prepare(`
  update voice_call_logs
  set external_call_id = @external_call_id,
      source = @source,
      provider = @provider,
      caller_name = @caller_name,
      email = @email,
      phone = @phone,
      company_name = @company_name,
      detected_intent = @detected_intent,
      transcript_json = @transcript_json,
      summary = @summary,
      outcome = @outcome,
      ticket_reference = @ticket_reference,
      lead_reference = @lead_reference,
      callback_reference = @callback_reference,
      escalation_requested = @escalation_requested,
      status = @status,
      created_by = @created_by,
      metadata_json = @metadata_json,
      updated_at = @updated_at
  where id = @id
`);

const insertVoiceCallEventStmt = db.prepare(`
  insert into voice_call_events (
    id, voice_call_id, event_type, metadata_json, created_at
  ) values (
    @id, @voice_call_id, @event_type, @metadata_json, @created_at
  )
`);

const listVoiceCallEventsStmt = db.prepare(`
  select *
  from voice_call_events
  where voice_call_id = @voice_call_id
  order by datetime(created_at) asc
`);

const countUsersStmt = db.prepare(`
  select count(*) as count
  from auth_users
`);

const countOrganizationsStmt = db.prepare(`
  select count(*) as count
  from organizations
`);

const normalizeSequenceFromDisplayId = (displayId) => {
  const match = String(displayId || "").match(/CSP-(\d+)/i);
  if (!match) return null;
  const value = Number(match[1]);
  if (!Number.isFinite(value) || value <= 0) return null;
  return value;
};

const resolveSequenceNumberForMigration = (payload) => {
  const preferred =
    Number(payload.sequence_number) > 0
      ? Number(payload.sequence_number)
      : normalizeSequenceFromDisplayId(payload.request_id);

  if (preferred) {
    const existingBySequence = getRequestBySequenceStmt.get({ sequence_number: preferred });
    if (!existingBySequence || existingBySequence.request_id === payload.request_id) {
      return preferred;
    }
  }

  return Number(nextSequenceStmt.get()?.next_sequence || 1);
};

export const requestDb = {
  getNextSequenceNumber() {
    return Number(nextSequenceStmt.get()?.next_sequence || 1);
  },
  createRequest(payload) {
    const row = { ...payload, display_id: payload.display_id || payload.request_id, source: payload.source || "portal" };
    insertRequestStmt.run(row);
    return getRequestByIdStmt.get({ id: payload.id, created_by: null });
  },
  listRequests({ createdBy }) {
    return listRequestsStmt.all({ created_by: createdBy || null });
  },
  getRequestById({ id, createdBy }) {
    return getRequestByIdStmt.get({ id, created_by: createdBy || null }) || null;
  },
  getRequestByDisplayId(displayId) {
    if (!displayId) return null;
    return getRequestByDisplayIdStmt.get({ request_id: displayId }) || null;
  },
  upsertRequestFromMigration(input) {
    const existing = this.getRequestByDisplayId(input.request_id);
    const payload = {
      id: input.id || existing?.id || randomUUID(),
      display_id: input.display_id || input.request_id,
      request_id: input.request_id,
      sequence_number: resolveSequenceNumberForMigration({ ...input, request_id: input.request_id }),
      created_by: input.created_by || null,
      created_by_email: input.created_by_email || null,
      created_by_name: input.created_by_name || null,
      title: input.title,
      description: input.description,
      request_type: input.request_type,
      priority: input.priority,
      product_module: input.product_module || null,
      platform: input.platform,
      environment: input.environment,
      region: input.region || null,
      status: input.status || "Open",
      created_at: input.created_at,
      updated_at: input.updated_at,
      closed_at: input.closed_at || null,
      jira_key: input.jira_key || null,
      jira_url: input.jira_url || null,
      jira_sync_status: input.jira_sync_status || null,
      jira_last_error: input.jira_last_error || null,
      source: input.source || existing?.source || "portal",
      ai_validation_status: input.ai_validation_status || null,
      ai_validation_reason: input.ai_validation_reason || null,
      ai_confidence: Number.isFinite(Number(input.ai_confidence)) ? Number(input.ai_confidence) : null,
      ai_override_used: Number(input.ai_override_used) ? 1 : 0,
      ai_suggested_response: input.ai_suggested_response || null,
    };

    if (existing) {
      updateRequestFromMigrationStmt.run(payload);
      return { operation: "updated", row: this.getRequestByDisplayId(payload.request_id) };
    }

    insertRequestStmt.run(payload);
    return { operation: "inserted", row: this.getRequestByDisplayId(payload.request_id) };
  },
  updateRequestJiraState(payload) {
    updateRequestJiraStmt.run(payload);
    return getRequestByIdStmt.get({ id: payload.id, created_by: null });
  },
  updateRequestStatus({ id, status, updatedAt }) {
    const closedAt = status === "Resolved" ? updatedAt : null;
    updateRequestStatusStmt.run({ id, status, updated_at: updatedAt, closed_at: closedAt });
    return getRequestByIdStmt.get({ id, created_by: null });
  },
  createComment(payload) {
    insertCommentStmt.run({
      source: "portal",
      external_id: null,
      external_updated_at: null,
      deleted_at: null,
      ...payload,
    });
    return getCommentByIdStmt.get({ id: payload.id, request_id: payload.request_id }) || payload;
  },
  listComments(requestId) {
    return listCommentsStmt.all({ request_id: requestId });
  },
  getCommentByExternalId({ requestId, externalId }) {
    if (!requestId || !externalId) return null;
    return getCommentByExternalIdStmt.get({ request_id: requestId, external_id: externalId }) || null;
  },
  updateCommentExternalLink({ id, externalId, source = "portal", externalUpdatedAt = null }) {
    updateCommentExternalLinkStmt.run({
      id,
      external_id: externalId || null,
      source,
      external_updated_at: externalUpdatedAt,
    });
    return getCommentByIdStmt.get({ id, request_id: this.getCommentById({ id })?.request_id || "" }) || null;
  },
  getCommentById({ id, requestId = null }) {
    if (!id) return null;
    if (requestId) {
      return getCommentByIdStmt.get({ id, request_id: requestId }) || null;
    }
    return db
      .prepare(`
        select *
        from request_activity
        where id = ?
        limit 1
      `)
      .get(id);
  },
  upsertSyncedComment(payload) {
    const existing = payload.external_id
      ? getCommentByExternalIdStmt.get({ request_id: payload.request_id, external_id: payload.external_id })
      : null;

    if (existing) {
      updateCommentSyncStmt.run({
        id: existing.id,
        message: payload.message,
        created_by: payload.created_by || existing.created_by || null,
        source: payload.source || existing.source || "jira",
        external_id: payload.external_id || existing.external_id || null,
        external_updated_at: payload.external_updated_at || null,
        deleted_at: payload.deleted_at || null,
      });
      return getCommentByIdStmt.get({ id: existing.id, request_id: payload.request_id }) || existing;
    }

    const nextPayload = {
      id: payload.id || randomUUID(),
      created_by: payload.created_by || null,
      is_internal: Number(payload.is_internal || 0),
      source: payload.source || "jira",
      external_updated_at: payload.external_updated_at || null,
      deleted_at: payload.deleted_at || null,
      ...payload,
    };
    insertCommentStmt.run(nextPayload);
    return getCommentByIdStmt.get({ id: nextPayload.id, request_id: nextPayload.request_id }) || nextPayload;
  },
  createAttachment(payload) {
    insertAttachmentStmt.run({
      source: "portal",
      external_id: null,
      external_url: null,
      ...payload,
    });
    return getAttachmentByIdStmt.get({ id: payload.id, request_id: payload.request_id }) || payload;
  },
  listAttachments(requestId) {
    return listAttachmentsStmt.all({ request_id: requestId });
  },
  getAttachmentById({ id, requestId }) {
    return getAttachmentByIdStmt.get({ id, request_id: requestId }) || null;
  },
  getAttachmentByExternalId({ requestId, externalId }) {
    if (!requestId || !externalId) return null;
    return getAttachmentByExternalIdStmt.get({ request_id: requestId, external_id: externalId }) || null;
  },
  updateAttachmentExternalLink({ id, source = "portal", externalId = null, externalUrl = null, requestId = null }) {
    updateAttachmentExternalLinkStmt.run({
      id,
      source,
      external_id: externalId,
      external_url: externalUrl,
    });
    if (requestId) {
      return getAttachmentByIdStmt.get({ id, request_id: requestId }) || null;
    }
    return db
      .prepare(`
        select *
        from request_attachments
        where id = ?
        limit 1
      `)
      .get(id);
  },
  getRequestByJiraKey(jiraKey) {
    if (!jiraKey) return null;
    return db
      .prepare(`
        select *
        from requests
        where jira_key = ?
        limit 1
      `)
      .get(jiraKey);
  },
  createAuthUser(payload) {
    insertUserStmt.run(payload);
    return getUserByIdStmt.get({ id: payload.id }) || null;
  },
  getAuthUserByEmail(email) {
    if (!email) return null;
    return getUserByEmailStmt.get({ email }) || null;
  },
  getAuthUserById(id) {
    if (!id) return null;
    return getUserByIdStmt.get({ id }) || null;
  },
  updateAuthUser(payload) {
    updateUserStmt.run(payload);
    return getUserByIdStmt.get({ id: payload.id }) || null;
  },
  updateAuthUserProfile(payload) {
    updateUserProfileStmt.run(payload);
    return getUserByIdStmt.get({ id: payload.id }) || null;
  },
  createAuthSession(payload) {
    deleteExpiredAuthSessionsStmt.run({ now: payload.created_at });
    insertAuthSessionStmt.run(payload);
    return getAuthSessionByTokenHashStmt.get({ token_hash: payload.token_hash }) || null;
  },
  getAuthSessionByTokenHash(tokenHash) {
    if (!tokenHash) return null;
    deleteExpiredAuthSessionsStmt.run({ now: new Date().toISOString() });
    return getAuthSessionByTokenHashStmt.get({ token_hash: tokenHash }) || null;
  },
  deleteAuthSessionByTokenHash(tokenHash) {
    if (!tokenHash) return;
    deleteAuthSessionByTokenHashStmt.run({ token_hash: tokenHash });
  },
  deleteAuthSessionsByUserId(userId) {
    if (!userId) return;
    deleteAuthSessionsByUserIdStmt.run({ user_id: userId });
  },
  createAuthToken(payload) {
    deleteExpiredAuthTokensStmt.run({ now: payload.created_at });
    deleteAuthTokensForUserAndTypeStmt.run({ user_id: payload.user_id, token_type: payload.token_type });
    insertAuthTokenStmt.run(payload);
    return getAuthTokenStmt.get({ token_hash: payload.token_hash, token_type: payload.token_type }) || null;
  },
  getAuthToken(tokenHash, tokenType) {
    if (!tokenHash || !tokenType) return null;
    deleteExpiredAuthTokensStmt.run({ now: new Date().toISOString() });
    return getAuthTokenStmt.get({ token_hash: tokenHash, token_type: tokenType }) || null;
  },
  markAuthTokenUsed(id, usedAt) {
    markAuthTokenUsedStmt.run({ id, used_at: usedAt });
  },
  listOrganizations() {
    return listOrganizationsStmt.all();
  },
  countUsers() {
    return Number(countUsersStmt.get()?.count || 0);
  },
  countOrganizations() {
    return Number(countOrganizationsStmt.get()?.count || 0);
  },
  createVoiceSession(payload) {
    insertVoiceSessionStmt.run({
      status: "started",
      detected_intent: null,
      action_taken: null,
      action_reference: null,
      action_status: null,
      summary: null,
      source: "voice_ai",
      ended_at: null,
      metadata_json: null,
      ...payload,
    });
    return getVoiceSessionByIdStmt.get({ id: payload.id }) || null;
  },
  getVoiceSessionById(id) {
    if (!id) return null;
    return getVoiceSessionByIdStmt.get({ id }) || null;
  },
  updateVoiceSession(payload) {
    const existing = this.getVoiceSessionById(payload.id);
    if (!existing) return null;
    updateVoiceSessionStmt.run({
      id: payload.id,
      status: payload.status || existing.status || "started",
      detected_intent:
        payload.detected_intent !== undefined ? payload.detected_intent : existing.detected_intent || null,
      action_taken: payload.action_taken !== undefined ? payload.action_taken : existing.action_taken || null,
      action_reference:
        payload.action_reference !== undefined ? payload.action_reference : existing.action_reference || null,
      action_status: payload.action_status !== undefined ? payload.action_status : existing.action_status || null,
      summary: payload.summary !== undefined ? payload.summary : existing.summary || null,
      ended_at: payload.ended_at !== undefined ? payload.ended_at : existing.ended_at || null,
      metadata_json:
        payload.metadata_json !== undefined ? payload.metadata_json : existing.metadata_json || null,
    });
    return this.getVoiceSessionById(payload.id);
  },
  appendVoiceTranscriptEntry(payload) {
    if (payload.client_entry_id) {
      const existing = getVoiceTranscriptByClientEntryIdStmt.get({
        session_id: payload.session_id,
        client_entry_id: payload.client_entry_id,
      });
      if (existing) {
        return Number(existing.sequence_number || 0);
      }
    }
    const sequenceNumber =
      Number(payload.sequence_number) > 0
        ? Number(payload.sequence_number)
        : Number(nextVoiceTranscriptSequenceStmt.get({ session_id: payload.session_id })?.next_sequence || 1);
    insertVoiceTranscriptStmt.run({
      source: "voice_ai",
      created_at: new Date().toISOString(),
      client_entry_id: payload.client_entry_id || null,
      ...payload,
      sequence_number: sequenceNumber,
    });
    return sequenceNumber;
  },
  listVoiceTranscript(sessionId) {
    if (!sessionId) return [];
    return listVoiceTranscriptStmt.all({ session_id: sessionId });
  },
  createAssistantLead(payload) {
    insertAssistantLeadStmt.run({
      status: "new",
      source: "voice_ai",
      ...payload,
    });
    return getAssistantLeadByIdStmt.get({ id: payload.id }) || null;
  },
  createAssistantCallbackRequest(payload) {
    insertAssistantCallbackStmt.run({
      status: "requested",
      source: "voice_ai",
      ...payload,
    });
    return getAssistantCallbackByIdStmt.get({ id: payload.id }) || null;
  },
  createVoiceCallLog(payload) {
    insertVoiceCallLogStmt.run({
      external_call_id: null,
      source: "web",
      provider: "vapi",
      caller_name: null,
      email: null,
      phone: null,
      company_name: null,
      detected_intent: null,
      transcript_json: null,
      summary: null,
      outcome: null,
      ticket_reference: null,
      lead_reference: null,
      callback_reference: null,
      escalation_requested: 0,
      status: "started",
      created_by: null,
      metadata_json: null,
      ...payload,
    });
    return getVoiceCallLogByIdStmt.get({ id: payload.id }) || null;
  },
  getVoiceCallLogById(id) {
    if (!id) return null;
    return getVoiceCallLogByIdStmt.get({ id }) || null;
  },
  getVoiceCallLogByExternalId(externalCallId) {
    if (!externalCallId) return null;
    return getVoiceCallLogByExternalIdStmt.get({ external_call_id: externalCallId }) || null;
  },
  updateVoiceCallLog(payload) {
    const existing = this.getVoiceCallLogById(payload.id);
    if (!existing) return null;

    updateVoiceCallLogStmt.run({
      id: payload.id,
      external_call_id:
        payload.external_call_id !== undefined ? payload.external_call_id : existing.external_call_id || null,
      source: payload.source || existing.source || "web",
      provider: payload.provider || existing.provider || "vapi",
      caller_name: payload.caller_name !== undefined ? payload.caller_name : existing.caller_name || null,
      email: payload.email !== undefined ? payload.email : existing.email || null,
      phone: payload.phone !== undefined ? payload.phone : existing.phone || null,
      company_name: payload.company_name !== undefined ? payload.company_name : existing.company_name || null,
      detected_intent:
        payload.detected_intent !== undefined ? payload.detected_intent : existing.detected_intent || null,
      transcript_json:
        payload.transcript_json !== undefined ? payload.transcript_json : existing.transcript_json || null,
      summary: payload.summary !== undefined ? payload.summary : existing.summary || null,
      outcome: payload.outcome !== undefined ? payload.outcome : existing.outcome || null,
      ticket_reference:
        payload.ticket_reference !== undefined ? payload.ticket_reference : existing.ticket_reference || null,
      lead_reference:
        payload.lead_reference !== undefined ? payload.lead_reference : existing.lead_reference || null,
      callback_reference:
        payload.callback_reference !== undefined ? payload.callback_reference : existing.callback_reference || null,
      escalation_requested:
        payload.escalation_requested !== undefined
          ? Number(payload.escalation_requested) ? 1 : 0
          : Number(existing.escalation_requested) ? 1 : 0,
      status: payload.status || existing.status || "started",
      created_by: payload.created_by !== undefined ? payload.created_by : existing.created_by || null,
      metadata_json: payload.metadata_json !== undefined ? payload.metadata_json : existing.metadata_json || null,
      updated_at: payload.updated_at || new Date().toISOString(),
    });

    return this.getVoiceCallLogById(payload.id);
  },
  createVoiceCallEvent(payload) {
    insertVoiceCallEventStmt.run({
      metadata_json: null,
      ...payload,
    });
    return listVoiceCallEventsStmt.all({ voice_call_id: payload.voice_call_id }).slice(-1)[0] || null;
  },
  listVoiceCallEvents(voiceCallId) {
    if (!voiceCallId) return [];
    return listVoiceCallEventsStmt.all({ voice_call_id: voiceCallId });
  },
  getVoiceAnalytics() {
    return {
      totalVoiceSessions: Number(countVoiceSessionsStmt.get()?.count || 0),
      completedSessions: Number(countCompletedVoiceSessionsStmt.get()?.count || 0),
      leadsCreatedFromVoice: Number(countVoiceLeadsStmt.get()?.count || 0),
      ticketsCreatedFromVoice: Number(countVoiceTicketsStmt.get()?.count || 0),
      callbackRequestsFromVoice: Number(countVoiceCallbacksStmt.get()?.count || 0),
    };
  },
};

export const requestDbPath = dbPath;
