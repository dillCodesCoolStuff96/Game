// All database access lives here, so swapping storage only touches this file.
import { assignPrompts } from './drawing.js'
import { sampleBoard } from './sampleBoard.js'
import { supabase } from './supabase.js'

function unwrap({ data, error }) {
  if (error) throw error
  return data
}

export async function signOut() {
  await supabase.auth.signOut()
}

// Players don't make email accounts: each phone gets an anonymous user that
// stays signed in, so refreshing keeps them on their team.
export async function ensurePlayerSession() {
  const { data } = await supabase.auth.getSession()
  if (data.session) return data.session
  return unwrap(await supabase.auth.signInAnonymously()).session
}

// ---------- Rooms ----------

export async function createRoom(boardId) {
  return unwrap(await supabase.rpc('create_room', { p_board_id: boardId }))
}

export async function listMyRooms(userId) {
  return unwrap(
    await supabase
      .from('rooms')
      .select('id, code, created_at')
      .eq('host_id', userId)
      .order('created_at', { ascending: false })
      .limit(50),
  )
}

// Host: delete a game (its teams, players, buzzes, scores... go with it).
export async function deleteRoom(roomId) {
  unwrap(await supabase.from('rooms').delete().eq('id', roomId))
}

// Returns null when the room doesn't exist or this user hasn't joined it.
export async function getRoomByCode(code) {
  return unwrap(
    await supabase.from('rooms').select('id').eq('code', code.toUpperCase()).maybeSingle(),
  )
}

export async function joinRoom(code, name) {
  return unwrap(await supabase.rpc('join_room', { p_code: code, p_name: name }))
}

// Queries for the question on screen: they depend on the room's round and
// whether an all-play / drawing question is up.
function roundQueries(roomId, room) {
  return [
    supabase
      .from('buzzes')
      .select('*')
      .eq('room_id', roomId)
      .eq('round', room.buzz_round)
      .order('id'),
    // All-play answers (players only get their own team's).
    room.allplay
      ? supabase
          .from('allplay_answers')
          .select('*')
          .eq('room_id', roomId)
          .eq('round', room.buzz_round)
          .eq('removed', false)
          .order('id')
      : { data: [] },
    // Drawing photos (players only get their own team's).
    room.allplay?.format === 'drawing'
      ? supabase
          .from('drawings')
          .select('*')
          .eq('room_id', roomId)
          .eq('round', room.buzz_round)
          .order('id')
      : { data: [] },
  ]
}

const sameRound = (a, b) =>
  a.buzz_round === b.buzz_round &&
  Boolean(a.allplay) === Boolean(b.allplay) &&
  a.allplay?.format === b.allplay?.format

// Loads everything about a room. Given the room as last loaded, every query
// runs at once (one round trip); only if the round changed meanwhile are the
// round's queries run again.
export async function loadRoomState(roomId, lastRoom = null) {
  const roomQuery = supabase.from('rooms').select('*').eq('id', roomId).single()
  const restQueries = [
    supabase.from('teams').select('*').eq('room_id', roomId).order('created_at'),
    supabase.from('players').select('*').eq('room_id', roomId).order('joined_at'),
    supabase.from('played_questions').select('question_id').eq('room_id', roomId),
  ]

  let room
  let rest
  let round
  if (lastRoom) {
    const results = await Promise.all([roomQuery, ...restQueries, ...roundQueries(roomId, lastRoom)])
    room = unwrap(results[0])
    rest = results.slice(1, 4)
    round = sameRound(room, lastRoom)
      ? results.slice(4)
      : await Promise.all(roundQueries(roomId, room))
  } else {
    room = unwrap(await roomQuery)
    ;[rest, round] = await Promise.all([
      Promise.all(restQueries),
      Promise.all(roundQueries(roomId, room)),
    ])
  }

  const [teams, players, played] = rest
  const [buzzes, answers, drawings] = round
  // Final Jeopardy wagers/answers (players only get their own team's).
  let finalEntries = []
  if (room.final) {
    const res = await supabase.from('final_entries').select('*').eq('room_id', roomId)
    finalEntries = res.error ? [] : res.data
  }
  return {
    finalEntries,
    room,
    teams: unwrap(teams),
    players: unwrap(players),
    buzzes: unwrap(buzzes),
    played: new Set(unwrap(played).map((p) => p.question_id)),
    answers: unwrap(answers),
    drawings: unwrap(drawings),
  }
}

// Calls onChange whenever anything in the room changes, and after every
// (re)connect so a phone waking from sleep catches up.
export function subscribeRoom(roomId, onChange) {
  const channel = supabase.channel(`room-${roomId}`)
  for (const table of ['teams', 'players', 'buzzes', 'played_questions', 'allplay_answers', 'drawings', 'final_entries']) {
    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table, filter: `room_id=eq.${roomId}` },
      onChange,
    )
  }
  channel.on(
    'postgres_changes',
    { event: '*', schema: 'public', table: 'rooms', filter: `id=eq.${roomId}` },
    onChange,
  )
  channel.subscribe((status) => {
    if (status === 'SUBSCRIBED') onChange()
  })
  return () => supabase.removeChannel(channel)
}

// ---------- Buzzer (host) ----------

// Opening starts a new round, which clears the last round's buzzes.
export async function openBuzzers(room) {
  unwrap(
    await supabase
      .from('rooms')
      .update({ buzz_open: true, buzz_round: room.buzz_round + 1 })
      .eq('id', room.id),
  )
}

export async function closeBuzzers(roomId) {
  unwrap(await supabase.from('rooms').update({ buzz_open: false }).eq('id', roomId))
}

// ---------- Teams ----------

export async function createTeam(roomId, name) {
  const { data, error } = await supabase
    .from('teams')
    .insert({ room_id: roomId, name: name.trim() })
    .select()
    .single()
  if (error?.code === '23505') throw new Error('That team name is taken.')
  if (error) throw error
  return data
}

export async function deleteTeam(teamId) {
  unwrap(await supabase.from('teams').delete().eq('id', teamId))
}

export async function setMyTeam(roomId, userId, teamId) {
  unwrap(
    await supabase
      .from('players')
      .update({ team_id: teamId })
      .eq('room_id', roomId)
      .eq('user_id', userId),
  )
}

// ---------- Buzzer (players) ----------

export async function buzz(roomId) {
  return unwrap(await supabase.rpc('buzz', { p_room_id: roomId }))
}

// Host's TV calls this when a team's answer time runs out; the team may then
// buzz again.
export async function expireBuzz(buzzId) {
  unwrap(await supabase.from('buzzes').update({ expired: true }).eq('id', buzzId))
}

// ---------- Boards ----------

// The host's most recent board, creating the sample one if they have none.
export async function ensureBoard() {
  const boards = unwrap(
    await supabase.from('boards').select('id').order('created_at', { ascending: false }).limit(1),
  )
  if (boards.length) return boards[0].id

  const board = unwrap(
    await supabase.from('boards').insert({ title: sampleBoard.title }).select('id').single(),
  )
  const categories = unwrap(
    await supabase
      .from('categories')
      .insert(sampleBoard.categories.map((c, i) => ({ board_id: board.id, position: i, name: c.name })))
      .select('id, position'),
  )
  const questions = categories.flatMap((category) =>
    sampleBoard.categories[category.position].questions.map((question, i) => {
      const { kind, prompt, answer, allplay, spotdiff } = Array.isArray(question)
        ? { prompt: question[0], answer: question[1] }
        : question
      return {
        category_id: category.id,
        value: (i + 1) * 100,
        prompt,
        answer,
        kind: kind ?? (allplay ? 'allplay' : 'buzz'),
        allplay: allplay ?? null,
        spotdiff: spotdiff ?? null,
      }
    }),
  )
  unwrap(await supabase.from('questions').insert(questions))
  unwrap(
    await supabase
      .from('bonus_decks')
      .insert(sampleBoard.bonusDecks.map((deck) => ({ ...deck, board_id: board.id }))),
  )
  return board.id
}

// Categories in order, each with its questions sorted by value.
export async function loadBoard(boardId) {
  const categories = unwrap(
    await supabase
      .from('categories')
      .select('id, name, position, questions(id, value, prompt, answer, image_url, kind, allplay, spotdiff, fuzzy_seconds, answer_seconds)')
      .eq('board_id', boardId)
      .order('position'),
  )
  for (const category of categories) category.questions.sort((a, b) => a.value - b.value)
  return categories
}

// ---------- Playing questions (host) ----------

// Shows a question with the buzzers closed and the last question's buzzes
// cleared. For all-play and drawing questions, players get the format and box
// labels (never the answers).
export async function showQuestion(room, question, teams = []) {
  let allplay = null
  if (question.kind === 'allplay' && question.allplay) {
    allplay = {
      format: question.allplay.format,
      prompt: question.prompt,
      labels:
        question.allplay.format === 'blanks' ? question.allplay.items.map((item) => item.label) : [],
      seconds: question.allplay.seconds,
      penalty: Boolean(question.allplay.penalty),
      // List questions with a limit: at most this many answers per team.
      max: question.allplay.format === 'list' && question.allplay.limit ? question.allplay.items.length : null,
    }
    // Picture boxes: phones show each box's picture next to it.
    if (question.allplay.pictures) {
      allplay.images = question.allplay.items.map((item) => item.image_url)
    }
    // Put-in-order questions: every answer is shown, shuffled, for teams to place.
    if (question.allplay.order) {
      allplay.order = true
      allplay.bank = question.allplay.items
        .map((item) => item.answer.split('/')[0].trim())
        .map((name) => [Math.random(), name])
        .sort((a, b) => a[0] - b[0])
        .map(([, name]) => name)
    }
  } else if (question.kind === 'drawing') {
    const prompts = question.allplay?.prompts ?? []
    allplay = {
      format: 'drawing',
      prompt: question.prompt,
      seconds: question.allplay?.seconds ?? 180,
      // Each team's secret prompt, when the question has a list of them.
      assignments: prompts.length ? assignPrompts(prompts, teams) : null,
    }
  }
  unwrap(
    await supabase
      .from('rooms')
      .update({
        phase: 'question',
        current_question_id: question.id,
        // Buzzers open the moment a buzz-in question is picked; all-play and
        // drawing questions don't use them.
        buzz_open: !['allplay', 'drawing'].includes(question.kind),
        buzz_round: room.buzz_round + 1,
        allplay,
        allplay_ends_at: null,
        // Santa's 2X: this square pays double if it was marked; any pick
        // clears the marks.
        question_multiplier: room.santa?.squares?.includes(question.id) ? 2 : 1,
        santa: null,
      })
      .eq('id', room.id),
  )
}

export async function judgeAnswer(buzzId, correct) {
  unwrap(await supabase.rpc('judge_answer', { p_buzz_id: buzzId, p_correct: correct }))
}

export async function revealAnswer(roomId) {
  unwrap(await supabase.rpc('finish_question', { p_room_id: roomId }))
}

export async function backToBoard(roomId) {
  unwrap(
    await supabase
      .from('rooms')
      .update({
        phase: 'board',
        current_question_id: null,
        buzz_open: false,
        allplay: null,
        allplay_ends_at: null,
        question_multiplier: 1,
      })
      .eq('id', roomId),
  )
}

export async function reopenQuestion(roomId, questionId) {
  unwrap(
    await supabase
      .from('played_questions')
      .delete()
      .eq('room_id', roomId)
      .eq('question_id', questionId),
  )
}

export async function undoLastScore(roomId) {
  unwrap(await supabase.rpc('undo_last_score', { p_room_id: roomId }))
}

// Add (or with a negative number, take away) points for a team by hand.
export async function adjustScore(teamId, points) {
  unwrap(await supabase.rpc('adjust_score', { p_team_id: teamId, p_points: points }))
}

// ---------- All-play ----------

// Host: start the countdown, or lock answers now with 0.
export async function setAllPlayTimer(roomId, seconds) {
  unwrap(await supabase.rpc('set_allplay_timer', { p_room_id: roomId, p_seconds: seconds }))
}

// Host: save the grading and give the winners the square's value.
export async function awardAllPlay(roomId, winnerTeamIds, correctAnswerIds) {
  unwrap(
    await supabase.rpc('award_allplay', {
      p_room_id: roomId,
      p_team_ids: winnerTeamIds,
      p_correct_ids: correctAnswerIds,
    }),
  )
}

// Players: add to / remove from the team's list.
export async function addAllPlayAnswer(roomId, text) {
  unwrap(await supabase.rpc('allplay_add', { p_room_id: roomId, p_text: text }))
}

export async function removeAllPlayAnswer(answerId) {
  unwrap(await supabase.rpc('allplay_remove', { p_answer_id: answerId }))
}

// Players: fill in one box (blanks/single).
export async function setAllPlayAnswer(roomId, slot, text) {
  unwrap(await supabase.rpc('allplay_set', { p_room_id: roomId, p_slot: slot, p_text: text }))
}

// ---------- Editing questions (host) ----------

export async function renameCategory(categoryId, name) {
  unwrap(await supabase.from('categories').update({ name }).eq('id', categoryId))
}

export async function updateQuestion(questionId, fields) {
  unwrap(await supabase.from('questions').update(fields).eq('id', questionId))
}

// Uploads an image into the host's folder and returns its public URL.
export async function uploadQuestionImage(file) {
  const { data } = await supabase.auth.getSession()
  const extension = (file.name.split('.').pop() || 'png').toLowerCase()
  const name = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${extension}`
  const path = `${data.session.user.id}/${name}`
  unwrap(await supabase.storage.from('question-images').upload(path, file, { contentType: file.type }))
  return supabase.storage.from('question-images').getPublicUrl(path).data.publicUrl
}

// Host: switch Christmas mode on or off for this game (phones follow).
export async function setChristmas(roomId, on) {
  unwrap(await supabase.rpc('set_christmas', { p_room_id: roomId, p_on: on }))
}

// ---------- Wheel ----------

// The board's wheel setup: { chance, slices: [{ type, amount? }] }.
export async function loadWheel(boardId) {
  return unwrap(await supabase.from('boards').select('wheel').eq('id', boardId).single()).wheel
}

export async function saveWheel(boardId, wheel) {
  unwrap(await supabase.from('boards').update({ wheel }).eq('id', boardId))
}

// Host: show the wheel for a team.
export async function startWheel(roomId, teamId) {
  unwrap(await supabase.rpc('start_wheel', { p_room_id: roomId, p_team_id: teamId }))
}

// Spinning team (or host): the server picks the slice.
export async function spinWheel(roomId) {
  unwrap(await supabase.rpc('spin_wheel', { p_room_id: roomId }))
}

// Host's TV, when the spin animation stops: apply the slice.
export async function resolveWheel(roomId) {
  unwrap(await supabase.rpc('resolve_wheel', { p_room_id: roomId }))
}

// After a Steal slice: who to take the points from.
export async function wheelSteal(roomId, targetTeamId) {
  unwrap(await supabase.rpc('wheel_steal', { p_room_id: roomId, p_target_team_id: targetTeamId }))
}

// After a Shots slice: the team drank `count` shots / shotguns.
export async function wheelShots(roomId, count) {
  unwrap(await supabase.rpc('wheel_shots', { p_room_id: roomId, p_count: count }))
}

export async function closeWheel(roomId) {
  unwrap(await supabase.rpc('close_wheel', { p_room_id: roomId }))
}

// ---------- Bonus games ----------

export async function loadBonusDecks(boardId) {
  return unwrap(
    await supabase.from('bonus_decks').select('*').eq('board_id', boardId).order('created_at'),
  )
}

// Creates the deck if it has no id yet; returns the saved deck.
export async function saveBonusDeck(deck) {
  const { id, ...fields } = deck
  const query = id
    ? supabase.from('bonus_decks').update(fields).eq('id', id)
    : supabase.from('bonus_decks').insert(fields)
  return unwrap(await query.select().single())
}

export async function deleteBonusDeck(deckId) {
  unwrap(await supabase.from('bonus_decks').delete().eq('id', deckId))
}

// Host: offer a bonus game to a team (that deck, or a random one).
export async function startBonus(roomId, teamId, deckId = null) {
  unwrap(
    await supabase.rpc('start_bonus', { p_room_id: roomId, p_team_id: teamId, p_deck_id: deckId }),
  )
}

// Host: after a bonus slice, list the bonus games for the team to pick from.
export async function offerBonusChoice(roomId, options) {
  unwrap(await supabase.rpc('offer_bonus_choice', { p_room_id: roomId, p_options: options }))
}

// Team (or host): pick one of the listed bonus games.
export async function chooseBonus(roomId, option) {
  unwrap(await supabase.rpc('choose_bonus', { p_room_id: roomId, p_option: option }))
}

// Team (or host): play for it, or keep the points.
export async function bonusChoose(roomId, play) {
  unwrap(await supabase.rpc('bonus_choose', { p_room_id: roomId, p_play: play }))
}

export async function bonusStart(roomId) {
  unwrap(await supabase.rpc('bonus_start', { p_room_id: roomId }))
}

export async function bonusMark(roomId, correct) {
  unwrap(await supabase.rpc('bonus_mark', { p_room_id: roomId, p_correct: correct }))
}

// Wrong game picked: back to the bonus game list (migration 029). Un-greys the
// game and refunds traded points.
export async function bonusRepick(roomId) {
  unwrap(await supabase.rpc('bonus_repick', { p_room_id: roomId }))
}

export async function bonusFinish(roomId) {
  unwrap(await supabase.rpc('bonus_finish', { p_room_id: roomId }))
}

export async function closeBonus(roomId) {
  unwrap(await supabase.rpc('close_bonus', { p_room_id: roomId }))
}

// ---------- Drawing questions ----------

// Shrinks a phone photo to a JPEG at most 1600px across, so uploads are quick.
async function shrinkPhoto(file) {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
}

// Player: upload a photo of the team's drawing and hand it in.
export async function submitDrawing(roomId, file) {
  const { data } = await supabase.auth.getSession()
  const photo = await shrinkPhoto(file)
  const name = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}.jpg`
  const path = `drawings/${data.session.user.id}/${name}`
  unwrap(
    await supabase.storage.from('question-images').upload(path, photo, { contentType: 'image/jpeg' }),
  )
  const url = supabase.storage.from('question-images').getPublicUrl(path).data.publicUrl
  unwrap(await supabase.rpc('submit_drawing', { p_room_id: roomId, p_image_url: url }))
}

// Host: ask the AI judge (server function) to score the drawings.
export async function judgeDrawings(roomId) {
  const { data } = await supabase.auth.getSession()
  const response = await fetch('/api/judge-drawings', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${data.session.access_token}`,
    },
    body: JSON.stringify({ roomId }),
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(body.error ?? 'The AI judge could not be reached')
  return body.verdicts
}

// Host: give late-joining teams their secret drawing prompts.
export async function setDrawingAssignments(room, assignments) {
  unwrap(
    await supabase
      .from('rooms')
      .update({ allplay: { ...room.allplay, assignments } })
      .eq('id', room.id),
  )
}

// ---------- Bonus room (match 3) ----------

// The board's bonus room setup: { symbols: [{ emoji, points, count }] }.
// Sounds: { moments: { key: url }, board: [{ label, url }] } (migration 025).
export async function loadSounds(boardId) {
  const { data, error } = await supabase.from('boards').select('sounds').eq('id', boardId).single()
  if (error) return {}
  return data.sounds ?? {}
}

export async function saveSounds(boardId, sounds) {
  unwrap(await supabase.from('boards').update({ sounds }).eq('id', boardId))
}

// Uploads a recording (Blob) or audio file into the host's folder; returns its URL.
export async function uploadSound(blob) {
  const { data } = await supabase.auth.getSession()
  const type = (blob.type || 'audio/webm').split(';')[0]
  const extension = { 'audio/mp4': 'm4a', 'audio/mpeg': 'mp3', 'audio/ogg': 'ogg', 'audio/wav': 'wav', 'audio/x-m4a': 'm4a' }[type] || 'webm'
  const path = `${data.session.user.id}/sounds/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${extension}`
  unwrap(await supabase.storage.from('question-images').upload(path, blob, { contentType: type }))
  return supabase.storage.from('question-images').getPublicUrl(path).data.publicUrl
}

// Admin phone: play a soundboard clip on the TV.
// Admin phone: Correct / Pass in a bonus game. The TV does the marking (same as
// its C / P keys), so the answer flash and break-even party still happen.
export async function cueBonusMark(roomId, correct) {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  unwrap(await supabase.from('rooms').update({ sound_cue: { mark: correct, id } }).eq('id', roomId))
}

export async function cueSound(roomId, url) {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  unwrap(await supabase.from('rooms').update({ sound_cue: { url, id } }).eq('id', roomId))
}

// Hot seat setup: { base, questions: [{ prompt, answer }] } (migration 026).
export async function loadHotSeat(boardId) {
  const { data, error } = await supabase.from('boards').select('hotseat').eq('id', boardId).single()
  if (error) return {}
  return data.hotseat ?? {}
}

export async function saveHotSeat(boardId, hotseat) {
  unwrap(await supabase.from('boards').update({ hotseat }).eq('id', boardId))
}

// Host: start a hot seat (and mark its question used for this game).
export async function startHotSeat(roomId, hotseat, used) {
  unwrap(await supabase.from('rooms').update({ hotseat, hotseat_used: used }).eq('id', roomId))
}

// Host: update the live hot seat (null clears it).
// Every hot seat question unused again (for testing, or a long game).
export async function resetHotSeats(roomId) {
  unwrap(await supabase.from('rooms').update({ hotseat_used: [] }).eq('id', roomId))
}

// Player: pick up the hot seat phone (migration 030). True if you got it first.
export async function hotSeatPickup(roomId) {
  return unwrap(await supabase.rpc('hot_seat_pickup', { p_room_id: roomId }))
}

// Undo an accidental hot seat: close it and give its question back.
export async function undoHotSeat(roomId, hotseat, used = []) {
  const back = used.filter((i) => i !== hotseat?.index)
  unwrap(await supabase.from('rooms').update({ hotseat: null, hotseat_used: back }).eq('id', roomId))
}

export async function setHotSeat(roomId, hotseat) {
  unwrap(await supabase.from('rooms').update({ hotseat }).eq('id', roomId))
}

// Host: Santa marks squares 2X (and counts the visit).
export async function startSanta(roomId, squares, used) {
  const santa = { id: `${Date.now()}`, squares }
  unwrap(await supabase.from('rooms').update({ santa, santa_used: used }).eq('id', roomId))
}

// ---------- Final Jeopardy (migration 028) ----------

export async function loadFinal(boardId) {
  const { data, error } = await supabase.from('boards').select('final').eq('id', boardId).single()
  if (error) return {}
  return data.final ?? {}
}

export async function saveFinal(boardId, final) {
  unwrap(await supabase.from('boards').update({ final }).eq('id', boardId))
}

// Host: start (clearing last time's entries) or update the live state; null closes it.
export async function startFinal(roomId, final) {
  unwrap(await supabase.rpc('final_clear', { p_room_id: roomId }))
  unwrap(await supabase.from('rooms').update({ final }).eq('id', roomId))
}

export async function setFinal(roomId, final) {
  unwrap(await supabase.from('rooms').update({ final }).eq('id', roomId))
}

export async function finalWager(roomId, wager) {
  unwrap(await supabase.rpc('final_wager', { p_room_id: roomId, p_wager: wager }))
}

export async function finalAnswer(roomId, answer) {
  unwrap(await supabase.rpc('final_answer', { p_room_id: roomId, p_answer: answer }))
}

export async function finalJudge(roomId, teamId, correct) {
  unwrap(await supabase.rpc('final_judge', { p_room_id: roomId, p_team_id: teamId, p_correct: correct }))
}

// Sleigh crew: image URLs that pull Santa's sleigh (Christmas mode).
// Boards from before migration 023 have no crew.
export async function loadSleighCrew(boardId) {
  const { data, error } = await supabase.from('boards').select('sleigh').eq('id', boardId).single()
  if (error) return []
  return data.sleigh ?? []
}

export async function saveSleighCrew(boardId, sleigh) {
  unwrap(await supabase.from('boards').update({ sleigh }).eq('id', boardId))
}

export async function loadMatch3(boardId) {
  return unwrap(await supabase.from('boards').select('match3').eq('id', boardId).single()).match3
}

export async function saveMatch3(boardId, match3) {
  unwrap(await supabase.from('boards').update({ match3 }).eq('id', boardId))
}

// Host: open the bonus room for a team (the server shuffles the tiles).
export async function startMatch3(roomId, teamId) {
  unwrap(await supabase.rpc('start_match3', { p_room_id: roomId, p_team_id: teamId }))
}

// The team (or host) flips a tile.
export async function pickMatch3Tile(roomId, tile) {
  unwrap(await supabase.rpc('match3_pick', { p_room_id: roomId, p_tile: tile }))
}

export async function closeMatch3(roomId) {
  unwrap(await supabase.rpc('close_match3', { p_room_id: roomId }))
}
