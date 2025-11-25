import { describe, it, expect, beforeEach } from "vitest";
import { Cl } from "@stacks/transactions";

type Report = {
  submitter: string;
  ipfsHash: string;
  createdAt: bigint;
  votingEndsAt: bigint;
  totalStakeYes: bigint;
  totalStakeNo: bigint;
  validated: null | boolean;
  closed: boolean;
};

type Vote = {
  stake: bigint;
  vote: boolean;
};

class ValidatorMock {
  nextReportId = 0n;
  reports = new Map<bigint, Report>();
  votes = new Map<string, Vote>();
  rewardsClaimed = new Map<string, boolean>();
  balances = new Map<string, bigint>();
  blockHeight = 100n;
  contractPrincipal = "STVALIDATOR";

  constructor() {
    this.balances.set(this.contractPrincipal, 0n);
  }

  initiateReportValidation(ipfsHash: string, sender: string): { ok: true; value: bigint } | { ok: false; value: number } {
    const id = BigInt(this.nextReportId++);
    this.reports.set(id, {
      submitter: sender,
      ipfsHash: ipfsHash,
      createdAt: this.blockHeight,
      votingEndsAt: this.blockHeight + 1440n,
      totalStakeYes: 0n,
      totalStakeNo: 0n,
      validated: null,
      closed: false,
    });
    return { ok: true, value: id };
  }

  stakeVote(reportId: bigint, vote: boolean, amount: bigint, sender: string):
    | { ok: true; value: true }
    | { ok: false; value: number } {
    const report = this.reports.get(reportId);
    if (!report) return { ok: false, value: 101 };
    if (this.blockHeight > report.votingEndsAt || report.closed) return { ok: false, value: 104 };
    if (amount < 1000000n) return { ok: false, value: 106 };
    const key = `${reportId}-${sender}`;
    if (this.votes.has(key)) return { ok: false, value: 102 };

    this.balances.set(this.contractPrincipal, (this.balances.get(this.contractPrincipal) || 0n) + amount);
    this.votes.set(key, { stake: amount, vote });
    if (vote) {
      report.totalStakeYes += amount;
    } else {
      report.totalStakeNo += amount;
    }
    return { ok: true, value: true };
  }

  closeVoting(reportId: bigint):
    | { ok: true; value: true }
    | { ok: false; value: number } {
    const report = this.reports.get(reportId);
    if (!report) return { ok: false, value: 101 };
    if (report.closed) return { ok: false, value: 104 };
    if (this.blockHeight < report.votingEndsAt) return { ok: false, value: 105 };

    const total = report.totalStakeYes + report.totalStakeNo;
    const threshold = total === 0n ? 0n : (report.totalStakeYes * 100n) / total;
    const validated = threshold >= 51n;
    report.validated = validated;
    report.closed = true;
    return { ok: true, value: true };
  }

  claimReward(reportId: bigint, sender: string):
    | { ok: true; value: bigint }
    | { ok: false; value: number } {
    const report = this.reports.get(reportId);
    if (!report || !report.closed || report.validated === null) return { ok: false, value: 105 };
    const key = `${reportId}-${sender}`;
    const vote = this.votes.get(key);
    if (!vote) return { ok: false, value: 100 };
    if (this.rewardsClaimed.get(key)) return { ok: false, value: 108 };

    const won = vote.vote === report.validated;
    const reward = won ? vote.stake * 2n : 0n;
    this.rewardsClaimed.set(key, true);
    if (reward > 0n) {
      this.balances.set(this.contractPrincipal, this.balances.get(this.contractPrincipal)! - reward);
      this.balances.set(sender, (this.balances.get(sender) || 0n) + reward);
    }
    return { ok: true, value: reward };
  }

  emergencyWithdraw(reportId: bigint, sender: string): { ok: true; value: bigint } | { ok: false; value: number } {
    const key = `${reportId}-${sender}`;
    const vote = this.votes.get(key);
    if (!vote) return { ok: false, value: 100 };
    const report = this.reports.get(reportId);
    if (!report?.closed) return { ok: false, value: 105 };

    this.votes.delete(key);
    this.balances.set(this.contractPrincipal, this.balances.get(this.contractPrincipal)! - vote.stake);
    this.balances.set(sender, (this.balances.get(sender) || 0n) + vote.stake);
    return { ok: true, value: vote.stake };
  }

  advanceBlocks(n: bigint) {
    this.blockHeight += n;
  }
}

describe("validator.clar", () => {
  let mock: ValidatorMock;
  let alice = "STALICE";
  let bob = "STBOB";
  let carol = "STCAROL";

  beforeEach(() => {
    mock = new ValidatorMock();
  });

  it("initiates validation and returns report id", () => {
    const res = mock.initiateReportValidation("ipfs://abc123", alice);
    expect(res).toEqual({ ok: true, value: 0n });
    expect(mock.reports.size).toBe(1);
  });

  it("allows staking votes during voting period", () => {
    mock.initiateReportValidation("ipfs://abc123", alice);
    const res = mock.stakeVote(0n, true, 5000000n, bob);
    expect(res).toEqual({ ok: true, value: true });
    const report = mock.reports.get(0n)!;
    expect(report.totalStakeYes).toBe(5000000n);
  });

  it("rejects stake below minimum", () => {
    mock.initiateReportValidation("ipfs://abc123", alice);
    const res = mock.stakeVote(0n, true, 500000n, bob);
    expect(res).toEqual({ ok: false, value: 106 });
  });

  it("prevents double voting", () => {
    mock.initiateReportValidation("ipfs://abc123", alice);
    mock.stakeVote(0n, true, 5000000n, bob);
    const res = mock.stakeVote(0n, false, 3000000n, bob);
    expect(res).toEqual({ ok: false, value: 102 });
  });

  it("closes voting after duration and determines validation", () => {
    mock.initiateReportValidation("ipfs://abc123", alice);
    mock.stakeVote(0n, true, 7000000n, alice);
    mock.stakeVote(0n, true, 3000000n, bob);
    mock.stakeVote(0n, false, 4000000n, carol);
    mock.advanceBlocks(2000n);
    const close = mock.closeVoting(0n);
    expect(close).toEqual({ ok: true, value: true });
    const report = mock.reports.get(0n)!;
    expect(report.validated).toBe(true);
  });

  it("rewards correct voters with 2x stake", () => {
    mock.initiateReportValidation("ipfs://abc123", alice);
    mock.stakeVote(0n, true, 6000000n, alice);
    mock.stakeVote(0n, true, 4000000n, bob);
    mock.advanceBlocks(2000n);
    mock.closeVoting(0n);
    const reward = mock.claimReward(0n, alice);
    expect(reward).toEqual({ ok: true, value: 12000000n });
  });

  it("gives no reward to incorrect voters", () => {
    mock.initiateReportValidation("ipfs://abc123", alice);
    mock.stakeVote(0n, true, 3000000n, alice);
    mock.stakeVote(0n, false, 8000000n, bob);
    mock.advanceBlocks(2000n);
    mock.closeVoting(0n);
    const reward = mock.claimReward(0n, alice);
    expect(reward).toEqual({ ok: true, value: 0n });
  });

  it("prevents reward double-claim", () => {
    mock.initiateReportValidation("ipfs://abc123", alice);
    mock.stakeVote(0n, true, 5000000n, alice);
    mock.advanceBlocks(2000n);
    mock.closeVoting(0n);
    mock.claimReward(0n, alice);
    const second = mock.claimReward(0n, alice);
    expect(second).toEqual({ ok: false, value: 108 });
  });

  it("allows emergency withdrawal after voting closed", () => {
    mock.initiateReportValidation("ipfs://abc123", alice);
    mock.stakeVote(0n, true, 5000000n, bob);
    mock.advanceBlocks(2000n);
    mock.closeVoting(0n);
    const withdraw = mock.emergencyWithdraw(0n, bob);
    expect(withdraw).toEqual({ ok: true, value: 5000000n });
  });
});