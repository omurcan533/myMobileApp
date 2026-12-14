import { getLanguage, translate, type Language } from './i18n';
import { supabase } from './supabase';
import type { GameMode, GameResults, Side } from './types';

const MESSAGES: Record<string, string> = {
  players_not_ready: 'Bazı oyuncular henüz hazır değil.',
  readiness_closed: 'Bu hazırlık aşaması sona erdi. Güncel oyun bekleniyor.',
  invalid_ready_state: 'Hazır durumu kaydedilemedi.',
  readiness_unavailable: 'Hazırlık durumu yüklenemedi. Bağlantını kontrol edip yeniden dene.',
  community_consent_required: 'Devam etmeden topluluk kurallarını kabul et.',
  account_restricted: 'Bu hesap kısıtlandı. Destek adresinden itiraz edebilirsin.',
  blocked_room: 'Engelleme nedeniyle bu odaya katılamazsın.',
  content_not_allowed: 'Bu metin topluluk kurallarına uygun değil. Düzenleyip tekrar dene.',
  invalid_report: 'Bildirim bilgilerini kontrol et.',
  report_limit: 'Günlük bildirim sınırına ulaştın. Acil durumlar için destek adresine yaz.',
  invalid_policy_version: 'Kurallar güncellendi. Uygulamayı yenileyip tekrar dene.',

  already_answered: "Cevabın zaten kaydedildi.",
  already_started: "Oyun zaten başladı.",
  architect_change_not_allowed: "Mimar şu anda değiştirilemez.",
  invalid_pong_orientation: "Geçerli bir Pong yönü seç.",
  math_replay_unavailable: "Bu tahmin turu yeniden başlatılamıyor.",
  configuration_closed: "Oyun ayarları artık değiştirilemez.",
  custom_mode_only: "Bu ayar yalnızca Özel modda kullanılabilir.",
  invalid_candidate: "Geçerli bir takım arkadaşı seç.",
  invalid_control: "Bu kontrol kullanılamıyor.",
  invalid_game_selection: "Geçerli oyun türleri seç.",
  invalid_paths: "Çizgileri kurallara uygun birleştir.",
  invalid_target: "Odadaki geçerli bir oyuncuyu seç.",
  minigame_closed: "Mini oyun sona erdi.",
  minigame_not_found: "Mini oyun bulunamadı. Oyunu yenile.",
  minigame_over: "Mini oyunun süresi doldu.",
  naming_not_allowed: "Yaratığın adı şu anda değiştirilemez.",
  no_minigames_selected: "Önce en az bir mini oyun seç.",
  no_team: "Henüz bir takıma atanmadın.",
  not_a_riddle: "Bu turda bireysel cevabını gönder.",
  not_in_game: "Bu oyuna katılımın bulunamadı. Odaya yeniden katıl.",
  not_in_room: "Bu odada değilsin. Yeniden katıl.",
  not_live: "Oyun henüz başlamadı veya sona erdi.",
  not_selected_for_pong: "Bu maçta seyircisin; arkadaşlarını destekleyebilirsin.",
  not_started: "Oyun henüz başlamadı.",
  party_event_active: "Önce mevcut etkinliği tamamla.",
  pong_wrong_direction: "Bu yöndeki kontrol takım arkadaşına ait.",
  results_not_ready: "Sonuçlar henüz hazır değil.",
  round_not_found: "Tur bulunamadı. Oyunu yenile.",
  use_game_specific_action: "Cevabını oyun ekranındaki kontrollerle gönder.",
  invalid_language: 'Geçerli bir oyun dili seç.',
  language_locked: 'Dil yalnızca bekleme odasında değiştirilebilir.',
  no_unused_math_questions: 'Soru havuzu boş.',
  invalid_question_count: 'Önce 1, 3 veya 5 soru seç.',
  team_would_be_empty: 'Bu takımda başka oyuncu kalmıyor. Odayı kapatmak için ayrıca onay vermelisin.',
  player_management_closed: 'Oyuncuları yalnızca oyun aralarında çıkarabilirsin.',
  cannot_kick_host: 'Oda kurucusu bu menüden çıkarılamaz.',
  cannot_kick_bot: 'Test botlarını bekleme odasındaki bot ayarlarından değiştirebilirsin.',
  pong_waiting_for_team_choice: 'Takım seçimi henüz tamamlanmadı. Oyunu güncelleyip yeniden dene.',
  time_up: 'Bu turun süresi doldu. Güncel sonuçlar yükleniyor.',
  not_authenticated: 'Oturum açılamadı, tekrar dene.',
  room_not_found: 'Bu kodla bir oda bulunamadı.',
  nickname_taken: 'Bu takma ad odada alınmış.',
  invalid_nickname: 'Takma ad 1-20 karakter olmalı.',
  game_in_progress: 'Oyun çoktan başlamış.',
  friend_facts_disabled: 'Kişisel sorular bu odada kapalı.',
  friend_facts_incomplete: 'Takımları belirlemeden önce herkes kişisel soruları tamamlamalı.',
  room_full: 'Oda dolu (en fazla 12 kişi).',
  need_two_players: 'Başlamak için en az 2 kişi gerekli.',
  not_host: 'Bunu sadece oda kurucusu yapabilir.',
  locked: 'Biraz bekle, yanlış cevap cezan sürüyor.',
  round_closed: 'Tur kapandı.',
  rematch_not_ready: 'Kurucu henüz yeni bir lobi açmadı.',
  round_not_finished: 'Tekrar oynamak için mevcut turun bitmesini bekle.',
  game_moved_on: 'Oyun sonraki aşamaya geçti. Sayfanın güncellenmesini bekle.',
  game_paused: 'Oyun duraklatıldı.',
  too_early: 'Çok erken!',
  no_jokers_left: 'Jokerin kalmadı.',
  joker_not_allowed: 'Joker şu an kullanılamaz.',
  own_team_vote: 'Kendi takımına oy veremezsin.',
  voting_closed: 'Oylama kapandı.',
  no_questions: 'Soru havuzu boş.',
  teams_not_assigned: 'Önce takım dağılımı tamamlanmalı.',
  team_reveal_in_progress: 'Takım tanıtımı henüz tamamlanmadı.',
  invalid_answer: 'Cevap 1-80 karakter olmalı.',
  no_credits: 'Krediniz bitti.',
  no_more_letters: 'Açılabilecek harf kalmadı.',
  not_building_phase: 'İnşa aşaması tamamlanmış.',
  not_architect: 'İnşaat hazır butonuna sadece Mimar basabilir.',
  not_your_turn: 'Sıra sende değil!',
  duel_finished: 'Zar düellosu tamamlandı.',
  captain_duel_in_progress: 'Önce kaptanlık zar düellosu tamamlanmalı.',
  game_not_live: 'Parkur henüz başlamadı veya süresi doldu.',
  not_captain: 'Bu işlemi yalnızca takım kaptanı yapabilir.',
  invalid_captain_target: 'Kendi takımından başka bir oyuncu seç.',
  run_finished: 'Parkur zaten tamamlandı.',
  missing_survivor_board: 'Parkur verisi bulunamadı. Yeni oyun başlat.',
  invalid_survivor_path: 'Parkur verisi hatalı. Yeni oyun başlat.',
};

export class GameError extends Error {
  code: string;
  constructor(raw: string) {
    const code = Object.keys(MESSAGES).find((k) => new RegExp(`\\b${k}\\b`).test(raw)) ?? 'unknown';
    super(translate(MESSAGES[code] ?? 'Beklenmeyen bir hata oluştu. Lütfen tekrar dene.'));
    this.code = code;
  }
}

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new GameError(error.message);
  return data as T;
}

export type OpenRoom = { game_language?: Language; code: string; mode: string; phase: string; player_count: number; host_nickname: string; created_at: string };

export const api = {
  removeRoomPlayer: (room: string, player: string, confirmClose = false) => rpc<{room_closed:boolean;removed?:boolean}>('remove_room_player', {p_room:room,p_player:player,p_confirm_close:confirmClose}),
  closeRoom: (room: string) => rpc<void>('close_room', { p_room: room }),
  replayMathTie: (mg: string) => rpc<string>('replay_math_tie', { p_minigame: mg }),
  setPongOrientation: (mg: string, orientation: 'classic' | 'rotated') => rpc<void>('set_pong_orientation', { p_minigame: mg, p_orientation: orientation }),
  replayMemory: (mg: string) => rpc<string>('replay_memory', { p_minigame: mg }),
  openRooms: () => rpc<OpenRoom[]>('list_open_rooms_localized'),
  botSurvivorStep: (room:string)=>rpc<boolean>('bot_survivor_step',{p_room:room}),
  advanceTestBots: (room:string)=>rpc<{action:string;count?:number}>('advance_test_bots',{p_room:room}),
  setTestBots: (room:string,count:number)=>rpc<number>('set_test_bots',{p_room:room,p_count:count}),
  testBotsVote: (event:string)=>rpc<number>('test_bots_vote',{p_event:event}),
  createRoom: (nick: string, mode: GameMode = 'standard', language: Language = getLanguage()) =>
    rpc<{ room_id: string; code: string }>('create_room_localized', { p_nickname: nick, p_mode: mode, p_language: language }),
  setRoomGameLanguage: (room: string, language: Language) => rpc<void>('set_room_game_language', { p_room: room, p_language: language }),
  joinRoom: (code: string, nick: string) =>
    rpc<{ room_id: string; code: string }>('join_room', { p_code: code, p_nickname: nick }),
  setPlayerAvatar: (room: string, avatar: string) => rpc<void>('set_player_avatar', { p_room: room, p_avatar: avatar }),
  setRoomGames: (room: string, games: string[]) => rpc<void>('set_room_games', { p_room: room, p_games: games }),
  unlockRoomGames: (room: string) => rpc<void>('unlock_room_games', { p_room: room }),
  assignTeams: (room: string) => rpc<void>('assign_teams', { p_room: room }),
  setFriendFactsEnabled: (room: string, enabled: boolean) => rpc<void>('set_room_friend_facts_enabled', { p_room: room, p_enabled: enabled }),
  shuffleTeams: (room: string) => rpc<void>('shuffle_teams', { p_room: room }),
  startCaptainDuel: (room: string) => rpc<any>('start_captain_duel', { p_room: room }),
  rollCaptainDice: (room: string) => rpc<any>('roll_captain_dice', { p_room: room }),
  enterRoomRematch: (room: string) => rpc<{ room_id: string; code: string }>('enter_room_rematch', { p_room: room }),
  leaveRoom: (room: string) => rpc<void>('leave_room', { p_room: room }),
  kickRoomPlayer: (room: string, player: string) => rpc<void>('kick_room_player', { p_room: room, p_player: player }),
  startGame: (room: string) => rpc<void>('start_game', { p_room: room }),
  startGameWithPuzzleCounts: (room: string, anagram: number, riddle: number) =>
    rpc<void>('start_game_with_puzzle_counts', { p_room: room, p_anagram: anagram, p_riddle: riddle }),
  advance: (room: string) => rpc<{ phase: string; advanced: boolean }>('advance_game', { p_room: room }),
  advanceHost: (room: string) => rpc<{ phase: string; advanced: boolean }>('advance_game_host', { p_room: room }),
  enableBuildingBriefing: (room: string) => rpc<void>('enable_building_briefing', { p_room: room }),
  confirmBriefing: (room: string) => rpc<void>('confirm_briefing', { p_room: room }),
  requestPongStart: (room: string) => rpc<void>('request_pong_start', { p_room: room }),
  submitAnswer: (round: string, body: string) =>
    rpc<{ correct?: boolean; locked_until?: string; suggested?: boolean }>('submit_answer', { p_round: round, p_body: body }),
  submitFinal: (round: string, body: string) =>
    rpc<{ correct: boolean }>('submit_final', { p_round: round, p_body: body }),
  transferCaptain: (room: string, player: string) => rpc<void>('transfer_team_captain', { p_room: room, p_player: player }),
  playJoker: (room: string) => rpc<string>('use_joker', { p_room: room }),
  buyLetter: (round: string) => rpc<{ pos: number; letter: string }>('buy_letter', { p_round: round }),
  togglePause: (room: string) => rpc<boolean>('toggle_pause', { p_room: room }),
  setBuildingReady: (room: string, ready = true) =>
    rpc<{ ready_a: boolean; ready_b: boolean; phase: string }>('set_building_ready', { p_room: room, p_ready: ready }),
  setCreatureName: (room: string, name: string, title?: string | null) => {
    const params: Record<string, unknown> = { p_room: room, p_name: name };
    if (title) params.p_title = title;
    return rpc<void>('set_creature_name', params);
  },
  survivorReadMessages: (mg:string) => rpc<{id:number;nickname:string;body:string}[]>('survivor_read_messages',{p_minigame:mg}),
  survivorSendMessage: (mg:string,body:string) => rpc<void>('survivor_send_message',{p_minigame:mg,p_body:body}),
  survivorPreview: (mg: string) => rpc<{greens:number[];whiteRow:number;whiteCol:number}|null>('survivor_preview', {p_minigame:mg}),
  survivorReplay: (mg: string) => rpc<string>('survivor_replay', {p_minigame:mg}),
  survivorChoose: (mg: string,col: number) => rpc<{row:number;retry:boolean;failed:boolean;attempt:number;lastOutcome:string;reveal:{row:number;greenCol:number;whiteCol:number;selectedCol:number;outcome:string}}>('survivor_choose',{p_minigame:mg,p_col:col}),
  configureMathQuestions: (mg:string,count:1|3|5) => rpc<void>('configure_math_questions',{p_minigame:mg,p_count:count}),
  friendMemoryLeaderboard: (room:string)=>rpc<{player_id:string;nickname:string;correct:number;attempts:number}[]>('friend_memory_leaderboard',{p_room:room}),
  /* Gizli görevler geçici olarak kapalı; arayüzle birlikte yeniden etkinleştirilebilir.
  partyMySecretMission: (room:string)=>rpc<{key:number;status:'active'|'done'|'skipped'}|null>('party_my_secret_mission',{p_room:room}),
  partySecretMissionFinish: (room:string,status:'done'|'skipped')=>rpc<void>('party_secret_mission_finish',{p_room:room,p_status:status}),
  partySecretMissionResults: (room:string)=>rpc<{player_id:string;key:number;status:string}[]>('party_secret_mission_results',{p_room:room}),
  */
  partyCourtStart: (room:string,charge:string)=>rpc<string>('party_court_start',{p_room:room,p_charge:charge}),
  partyCourtState: (event:string)=>rpc<{defendant_id:string;prosecutor_id:string;defender_id:string;stage:'speeches'|'voting'|'verdict';speeches:{player_id:string;body:string}[];my_vote:boolean|null;votes_cast:number;votes_total:number;guilty_votes:number|null;innocent_votes:number|null}>('party_court_state',{p_event:event}),
  partyCourtSpeak: (event:string,body:string)=>rpc<void>('party_court_speak',{p_event:event,p_body:body}),
  partyCourtVote: (event:string,guilty:boolean)=>rpc<void>('party_court_vote',{p_event:event,p_guilty:guilty}),
  partyEventCurrent: (room:string)=>rpc<any>('party_event_current',{p_room:room}),
  partyEventStart: (room:string,kind:string,prompt:string)=>rpc<string>('party_event_start',{p_room:room,p_kind:kind,p_prompt:prompt}),
  partyEventVote: (event:string,target:string|null,answer:string|null=null)=>rpc<void>('party_event_vote',{p_event:event,p_target:target,p_answer:answer}),
  partyEventFinish: (event:string)=>rpc<void>('party_event_finish',{p_event:event}),
  partyTugPull: (event:string,force:number)=>rpc<{accepted:boolean;force:number}>('party_tug_pull',{p_event:event,p_force:force}),
  partyTugState: (event:string)=>rpc<{a:number;b:number;players:{nickname:string;side:string;force:number}[]}|null>('party_tug_state',{p_event:event}),
  partyTugReplay: (event:string)=>rpc<string>('party_tug_replay',{p_event:event}),
  minigameTugState: (id:string)=>rpc<{a:number;b:number}|null>('minigame_tug_state',{p_minigame:id}),
  minigameTugPull: (id:string,force:number)=>rpc<{accepted:boolean;force:number}>('minigame_tug_pull',{p_minigame:id,p_force:force}),
  minigameTugDuration: (id:string,seconds:number)=>rpc<void>('minigame_tug_duration',{p_minigame:id,p_seconds:seconds}),
  minigameTugReplay: (id:string,seconds:number)=>rpc<string>('minigame_tug_replay',{p_minigame:id,p_seconds:seconds}),
  continueTugResult: (id: string) => rpc<{ phase: string; advanced: boolean }>('continue_tug_result', { p_minigame: id }),
  partyLastAgeEvent: (room:string)=>rpc<string|null>('party_last_age_event',{p_room:room}),
  partyAgeResults: (event:string)=>rpc<{player_id:string;correct:number;total:number}[]>('party_age_results',{p_event:event}),
  saveFriendFacts: (room: string, facts: Record<string,string>) => rpc<void>('save_friend_facts',{p_room:room,p_facts:facts}),
  friendFactProgress: (room: string) => rpc<{player_id:string;count:number}[]>('friend_fact_progress',{p_room:room}),
  friendFactReveal: (room: string) => rpc<{player_id:string;question_key:string;answer:string}[]>('friend_fact_reveal',{p_room:room}),
  friendQuizQuestion: (mg: string) => rpc<{target_id:string;question_key:string;answered:boolean;correct:boolean|null}|null>('friend_quiz_question',{p_minigame:mg}),
  submitFriendGuess: (mg: string,guess: string) => rpc<boolean>('submit_friend_guess',{p_minigame:mg,p_guess:guess}),
  submitSongAnswer: (mg: string, answer: string) => rpc<boolean>('submit_song_answer', { p_minigame: mg, p_answer: answer }),
  submitLineConnect: (mg: string, paths: number[][][]) => rpc<boolean>('submit_line_connect', { p_minigame: mg, p_paths: paths }),
  reflexTrial: (mg: string, attempt: number | null = null) =>
    rpc<{attempts:number;ready_at:string|null;average_ms:number|null}>('reflex_trial', {p_minigame:mg,p_attempt:attempt}),
  minigameEntry: (mg: string, target?: string, guess?: number) => {
    const params: Record<string, unknown> = { p_minigame: mg, p_target: target ?? null, p_guess: guess ?? null };
    return rpc<void>('submit_minigame_entry', params);
  },
  castVote: (room: string, side: Side) => rpc<void>('cast_vote', { p_room: room, p_side: side }),
  voteArchitect: (room: string, candidate: string) =>
    rpc<boolean>('vote_architect', { p_room: room, p_candidate: candidate }),
  matchStory: (room: string) => rpc<{at:string;type:'round'|'minigame';data:any}[]>('party_match_story',{p_room:room}),
  results: (room: string) => rpc<GameResults>('get_results', { p_room: room }),
};
