//! Guarded PM: a parimutuel binary prediction market with built-in circuit breakers.
//!
//! The pitch: prediction markets get manipulated near close (one whale flips the pool
//! seconds before lock) and drained by resolution bugs. Guarded PM enforces safety rules
//! on-chain, inside the market, instead of trusting a front-end:
//!   * per-bet cap as a share of the pool (anti-whale)
//!   * a "cool-down" window before close where large bets are refused
//!   * a guardian who can pause, but never move funds
//!   * a dispute window between resolution and claims
//!
//! Funds are native SOL held in the market PDA. Payout is parimutuel minus a fee.

use anchor_lang::prelude::*;
use anchor_lang::system_program;

declare_id!("14ikkiVjN8eDTYyYRmXnodPJGCAHgL1M8Ti8SMPRa81o");

pub const BPS: u64 = 10_000;

#[program]
pub mod guarded_pm {
    use super::*;

    pub fn create_market(ctx: Context<CreateMarket>, args: CreateMarketArgs) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        require!(args.close_ts > now, PmError::BadTimes);
        require!(args.cooldown_secs >= 0 && args.cooldown_secs < args.close_ts - now, PmError::BadTimes);
        require!(args.fee_bps <= 500, PmError::FeeTooHigh);
        require!(args.max_bet_share_bps > 0 && args.max_bet_share_bps as u64 <= BPS, PmError::BadGuard);

        let m = &mut ctx.accounts.market;
        m.creator = ctx.accounts.creator.key();
        m.resolver = args.resolver;
        m.guardian = args.guardian;
        m.market_id = args.market_id;
        m.question = args.question;
        m.close_ts = args.close_ts;
        m.cooldown_secs = args.cooldown_secs;
        m.dispute_secs = args.dispute_secs;
        m.fee_bps = args.fee_bps;
        m.max_bet_share_bps = args.max_bet_share_bps;
        m.min_pool_for_share_cap = args.min_pool_for_share_cap;
        m.cooldown_max_bet = args.cooldown_max_bet;
        m.pool = [0, 0];
        m.state = MarketState::Open;
        m.outcome = None;
        m.resolved_ts = 0;
        m.bump = ctx.bumps.market;
        emit!(MarketCreated { market: m.key(), close_ts: m.close_ts });
        Ok(())
    }

    pub fn place_bet(ctx: Context<PlaceBet>, side: u8, amount: u64) -> Result<()> {
        require!(side < 2, PmError::BadSide);
        require!(amount > 0, PmError::ZeroAmount);
        let now = Clock::get()?.unix_timestamp;
        let market_key = ctx.accounts.market.key();
        let m = &mut ctx.accounts.market;
        require!(m.state == MarketState::Open, PmError::NotOpen);
        require!(now < m.close_ts, PmError::Closed);

        // Guard 1: single bet cannot exceed a share of the pool once the pool is meaningful.
        let total = m.pool[0].checked_add(m.pool[1]).ok_or(PmError::Overflow)?;
        if total >= m.min_pool_for_share_cap {
            let cap = (total as u128 * m.max_bet_share_bps as u128 / BPS as u128) as u64;
            require!(amount <= cap, PmError::BetExceedsShareCap);
        }

        // Guard 2: inside the cool-down window, large bets are refused. (Refusing rather than
        // auto-pausing matters: an auto-pause would let anyone freeze the market for free.)
        if now >= m.close_ts - m.cooldown_secs {
            require!(amount <= m.cooldown_max_bet, PmError::LateBetTooLarge);
        }

        system_program::transfer(
            CpiContext::new(
                ctx.accounts.system_program.to_account_info(),
                system_program::Transfer {
                    from: ctx.accounts.bettor.to_account_info(),
                    to: m.to_account_info(),
                },
            ),
            amount,
        )?;

        let pos = &mut ctx.accounts.position;
        if pos.owner == Pubkey::default() {
            pos.owner = ctx.accounts.bettor.key();
            pos.market = market_key;
            pos.bump = ctx.bumps.position;
        }
        pos.stake[side as usize] = pos.stake[side as usize].checked_add(amount).ok_or(PmError::Overflow)?;
        m.pool[side as usize] = m.pool[side as usize].checked_add(amount).ok_or(PmError::Overflow)?;

        emit!(BetPlaced { market: market_key, bettor: pos.owner, side, amount });
        Ok(())
    }

    /// Guardian can pause or unpause. Cannot resolve, cannot move funds.
    pub fn set_paused(ctx: Context<GuardianOnly>, paused: bool) -> Result<()> {
        let m = &mut ctx.accounts.market;
        match (paused, m.state) {
            (true, MarketState::Open) => m.state = MarketState::Paused,
            (false, MarketState::Paused) => m.state = MarketState::Open,
            _ => return err!(PmError::BadStateTransition),
        }
        emit!(PauseChanged { market: m.key(), paused });
        Ok(())
    }

    pub fn resolve(ctx: Context<ResolverOnly>, outcome: u8) -> Result<()> {
        require!(outcome < 2, PmError::BadSide);
        let now = Clock::get()?.unix_timestamp;
        let m = &mut ctx.accounts.market;
        require!(now >= m.close_ts, PmError::NotClosedYet);
        require!(matches!(m.state, MarketState::Open | MarketState::Paused), PmError::BadStateTransition);
        m.outcome = Some(outcome);
        m.resolved_ts = now;
        // If nobody backed the winning side, everyone is refunded instead.
        m.state = if m.pool[outcome as usize] == 0 { MarketState::Voided } else { MarketState::Resolved };
        emit!(Resolved { market: m.key(), outcome, voided: m.state == MarketState::Voided });
        Ok(())
    }

    /// Guardian can void a resolved market during the dispute window (refund everyone).
    pub fn void_market(ctx: Context<GuardianOnly>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let m = &mut ctx.accounts.market;
        let in_dispute = m.state == MarketState::Resolved && now < m.resolved_ts + m.dispute_secs;
        require!(in_dispute || m.state == MarketState::Paused, PmError::BadStateTransition);
        m.state = MarketState::Voided;
        emit!(Resolved { market: m.key(), outcome: u8::MAX, voided: true });
        Ok(())
    }

    pub fn claim(ctx: Context<Claim>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let m = &ctx.accounts.market;
        let pos = &mut ctx.accounts.position;
        require!(!pos.claimed, PmError::AlreadyClaimed);

        let payout = match m.state {
            MarketState::Voided => pos.stake[0].checked_add(pos.stake[1]).ok_or(PmError::Overflow)?,
            MarketState::Resolved => {
                require!(now >= m.resolved_ts + m.dispute_secs, PmError::InDisputeWindow);
                let w = m.outcome.ok_or(PmError::BadStateTransition)? as usize;
                parimutuel_payout(pos.stake[w], m.pool[w], m.pool[0] + m.pool[1], m.fee_bps)?
            }
            _ => return err!(PmError::NotClaimable),
        };
        pos.claimed = true;
        require!(payout > 0, PmError::NothingToClaim);

        // Market PDA is program-owned, so lamports can be moved directly.
        let market_ai = ctx.accounts.market.to_account_info();
        let rent_floor = Rent::get()?.minimum_balance(market_ai.data_len());
        require!(market_ai.lamports().saturating_sub(payout) >= rent_floor, PmError::Insolvent);
        **market_ai.try_borrow_mut_lamports()? -= payout;
        **ctx.accounts.owner.to_account_info().try_borrow_mut_lamports()? += payout;

        emit!(Claimed { market: market_ai.key(), owner: pos.owner, payout });
        Ok(())
    }
}

/// stake / winning_pool * total_pool, minus fee. Rounds down so the vault never goes short.
pub fn parimutuel_payout(stake: u64, winning_pool: u64, total_pool: u64, fee_bps: u16) -> Result<u64> {
    if stake == 0 {
        return Ok(0);
    }
    require!(winning_pool > 0, PmError::NothingToClaim);
    let gross = stake as u128 * total_pool as u128 / winning_pool as u128;
    let net = gross * (BPS as u128 - fee_bps as u128) / BPS as u128;
    u64::try_from(net).map_err(|_| error!(PmError::Overflow))
}

// ---------- accounts ----------

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct CreateMarketArgs {
    pub market_id: u64,
    pub question: String,
    pub resolver: Pubkey,
    pub guardian: Pubkey,
    pub close_ts: i64,
    pub cooldown_secs: i64,
    pub dispute_secs: i64,
    pub fee_bps: u16,
    pub max_bet_share_bps: u16,
    pub min_pool_for_share_cap: u64,
    pub cooldown_max_bet: u64,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace)]
pub enum MarketState {
    Open,
    Paused,
    Resolved,
    Voided,
}

#[account]
#[derive(InitSpace)]
pub struct Market {
    pub creator: Pubkey,
    pub resolver: Pubkey,
    pub guardian: Pubkey,
    pub market_id: u64,
    #[max_len(200)]
    pub question: String,
    pub close_ts: i64,
    pub cooldown_secs: i64,
    pub dispute_secs: i64,
    pub fee_bps: u16,
    pub max_bet_share_bps: u16,
    pub min_pool_for_share_cap: u64,
    pub cooldown_max_bet: u64,
    pub pool: [u64; 2],
    pub state: MarketState,
    pub outcome: Option<u8>,
    pub resolved_ts: i64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Position {
    pub owner: Pubkey,
    pub market: Pubkey,
    pub stake: [u64; 2],
    pub claimed: bool,
    pub bump: u8,
}

#[derive(Accounts)]
#[instruction(args: CreateMarketArgs)]
pub struct CreateMarket<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    #[account(
        init,
        payer = creator,
        space = 8 + Market::INIT_SPACE,
        seeds = [b"market", creator.key().as_ref(), &args.market_id.to_le_bytes()],
        bump
    )]
    pub market: Account<'info, Market>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct PlaceBet<'info> {
    #[account(mut)]
    pub bettor: Signer<'info>,
    #[account(mut)]
    pub market: Account<'info, Market>,
    #[account(
        init_if_needed,
        payer = bettor,
        space = 8 + Position::INIT_SPACE,
        seeds = [b"position", market.key().as_ref(), bettor.key().as_ref()],
        bump
    )]
    pub position: Account<'info, Position>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct GuardianOnly<'info> {
    pub guardian: Signer<'info>,
    #[account(mut, has_one = guardian @ PmError::Unauthorized)]
    pub market: Account<'info, Market>,
}

#[derive(Accounts)]
pub struct ResolverOnly<'info> {
    pub resolver: Signer<'info>,
    #[account(mut, has_one = resolver @ PmError::Unauthorized)]
    pub market: Account<'info, Market>,
}

#[derive(Accounts)]
pub struct Claim<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut)]
    pub market: Account<'info, Market>,
    #[account(
        mut,
        seeds = [b"position", market.key().as_ref(), owner.key().as_ref()],
        bump = position.bump,
        has_one = owner @ PmError::Unauthorized,
        has_one = market @ PmError::Unauthorized,
    )]
    pub position: Account<'info, Position>,
}

// ---------- events & errors ----------

#[event]
pub struct MarketCreated { pub market: Pubkey, pub close_ts: i64 }
#[event]
pub struct BetPlaced { pub market: Pubkey, pub bettor: Pubkey, pub side: u8, pub amount: u64 }
#[event]
pub struct PauseChanged { pub market: Pubkey, pub paused: bool }
#[event]
pub struct Resolved { pub market: Pubkey, pub outcome: u8, pub voided: bool }
#[event]
pub struct Claimed { pub market: Pubkey, pub owner: Pubkey, pub payout: u64 }

#[error_code]
pub enum PmError {
    #[msg("Bad timestamps")] BadTimes,
    #[msg("Fee above 5%")] FeeTooHigh,
    #[msg("Bad guard config")] BadGuard,
    #[msg("Side must be 0 or 1")] BadSide,
    #[msg("Amount must be > 0")] ZeroAmount,
    #[msg("Market not open")] NotOpen,
    #[msg("Betting closed")] Closed,
    #[msg("Bet exceeds max share of pool")] BetExceedsShareCap,
    #[msg("Bet too large inside cool-down window")] LateBetTooLarge,
    #[msg("Arithmetic overflow")] Overflow,
    #[msg("Invalid state transition")] BadStateTransition,
    #[msg("Market has not closed")] NotClosedYet,
    #[msg("Still in dispute window")] InDisputeWindow,
    #[msg("Market not claimable")] NotClaimable,
    #[msg("Already claimed")] AlreadyClaimed,
    #[msg("Nothing to claim")] NothingToClaim,
    #[msg("Vault would drop below rent")] Insolvent,
    #[msg("Unauthorized")] Unauthorized,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn payout_is_proportional_and_never_exceeds_pool() {
        // 30 on YES, 70 on NO, YES wins, 1% fee
        let total = 100;
        assert_eq!(parimutuel_payout(30, 30, total, 100).unwrap(), 99);
        // two winners split
        let a = parimutuel_payout(10, 30, total, 100).unwrap();
        let b = parimutuel_payout(20, 30, total, 100).unwrap();
        assert!(a + b <= total);
        assert_eq!(parimutuel_payout(0, 30, total, 100).unwrap(), 0);
    }
}
