import assert from 'node:assert/strict';

export function exerciseBettingGame(game, variant) {
  let seed = 133771;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  let showdowns = 0;
  for (let round = 0; round < 300; round += 1) {
    const count = 2 + round % 5;
    let state = game.createInitialState({ playerCount: count, chips: round % 201, buttonIndex: round % count, random });
    const firstTotal = state.betting.players.reduce((sum, player) => sum + player.stack + player.committed, 0);
    for (let step = 0; step < 150 && !state.result; step += 1) {
      const index = state.currentPlayerIndex;
      assert.notEqual(index, null);
      const legal = game.getValidMoves(state, index);
      const move = game.getBotMove(state, index, random);
      assert.ok(legal.some(({ id }) => id === move?.id));
      if (step === 0 && round % 30 === 0) {
        const hint = game.getHint(state, index);
        assert.ok(legal.some(({ id }) => id === hint.move.id));
        assert.match(hint.explanation, /%/);
      }
      state = game.applyMove(state, move);
    }
    assert.ok(state.result, 'Ván ' + (round + 1) + ' phải kết thúc.');
    const committed = state.betting.players.reduce((sum, player) => sum + player.committed, 0);
    assert.equal(state.betting.players.reduce((sum, player) => sum + player.stack + player.committed, 0), firstTotal);
    assert.equal([...state.result.payouts, ...state.result.refunds].reduce((sum, value) => sum + value, 0), committed);
    for (const { eligible, winners } of state.result.pots) {
      assert.ok(winners.length > 0);
      assert.ok(winners.every((seat) => eligible.includes(seat) && !state.betting.players[seat].folded));
    }
    const cards = [...state.deck, ...state.burned, ...state.tableCards, ...state.players.flatMap(({ hand }) => hand)];
    assert.equal(cards.length, variant === 'stud' ? 32 : 52);
    assert.equal(new Set(cards.map(({ id }) => id)).size, cards.length);
    assert.deepEqual(game.getValidMoves(state), []);
    const revealed = state.players.filter(({ revealed }) => revealed);
    if (revealed.length) {
      showdowns += 1;
      assert.ok(revealed.length >= 2);
      assert.ok(revealed.every(({ hand }) => hand.length === (variant === 'stud' ? 5 : variant === 'lieng' ? 3 : 2)));
      if (variant === 'holdem') assert.equal(state.tableCards.length, 5);
    }
  }
  assert.ok(showdowns > 0);
}

export function playPassively(game, state, observed) {
  for (let step = 0; step < 30 && !state.result; step += 1) {
    observed(state);
    const move = game.getValidMoves(state).find(({ id }) => id === 'check' || id === 'call');
    assert.ok(move);
    state = game.applyMove(state, move);
  }
  assert.ok(state.result);
  return state;
}
