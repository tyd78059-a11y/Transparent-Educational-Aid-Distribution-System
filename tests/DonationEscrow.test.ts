import { describe, expect, it, beforeEach } from "vitest";

// Interfaces for type safety
interface ClarityResponse<T> {
  ok: boolean;
  value: T | number; // number for error codes
}

interface EscrowRecord {
  recipient: string;
  totalLocked: number;
  released: boolean;
  releaseConditionsMet: boolean;
  expiryBlock: number;
  metadata: string;
  admin: string;
  paused: boolean;
}

interface DonationRecord {
  amount: number;
  timestamp: number;
  refunded: boolean;
}

interface ContractState {
  escrows: Map<string, EscrowRecord>;
  donations: Map<string, DonationRecord>; // Key: `${campaignId}-${donor}`
  donorLists: Map<string, string[]>; // Key: campaignId, value: list of donors
  totalDonatedByDonor: Map<string, number>; // Key: donor, value: total donated
  contractOwner: string;
  blockHeight: number; // Mocked block height
}

// Mock contract implementation
class DonationEscrowMock {
  private state: ContractState = {
    escrows: new Map(),
    donations: new Map(),
    donorLists: new Map(),
    totalDonatedByDonor: new Map(),
    contractOwner: "deployer",
    blockHeight: 100,
  };

  private MAX_DONORS_PER_ESCROW = 100;
  private MAX_METADATA_LEN = 500;
  private ERR_UNAUTHORIZED = 100;
  private ERR_INVALID_AMOUNT = 101;
  private ERR_ESCROW_NOT_FOUND = 102;
  private ERR_ESCROW_ALREADY_RELEASED = 103;
  private ERR_ESCROW_NOT_RELEASABLE = 104;
  private ERR_INSUFFICIENT_FUNDS = 105;
  private ERR_PAUSED = 106;
  private ERR_INVALID_RECIPIENT = 107;
  private ERR_CAMPAIGN_EXPIRED = 108;
  private ERR_ALREADY_REFUNDED = 109;
  private ERR_INVALID_VERIFICATION = 110;
  private ERR_MAX_DONORS_EXCEEDED = 111;
  private ERR_METADATA_TOO_LONG = 112;

  // Helper to simulate block height increase
  advanceBlock() {
    this.state.blockHeight += 1;
  }

  // Private helpers mocked
  private isAdmin(campaignId: string, caller: string): boolean {
    const escrow = this.state.escrows.get(campaignId);
    return escrow ? escrow.admin === caller : false;
  }

  private isOwner(caller: string): boolean {
    return caller === this.state.contractOwner;
  }

  private checkAmount(amount: number): boolean {
    return amount > 0;
  }

  private appendDonor(campaignId: string, donor: string): ClarityResponse<boolean> {
    let donors = this.state.donorLists.get(campaignId) || [];
    if (donors.length >= this.MAX_DONORS_PER_ESCROW) {
      return { ok: false, value: this.ERR_MAX_DONORS_EXCEEDED };
    }
    donors = [...donors, donor];
    this.state.donorLists.set(campaignId, donors);
    return { ok: true, value: true };
  }

  private updateTotalDonated(donor: string, amount: number) {
    const current = this.state.totalDonatedByDonor.get(donor) || 0;
    this.state.totalDonatedByDonor.set(donor, current + amount);
  }

  createEscrow(
    caller: string,
    campaignId: string,
    recipient: string,
    expiryBlock: number,
    metadata: string
  ): ClarityResponse<boolean> {
    if (!this.isOwner(caller)) {
      return { ok: false, value: this.ERR_UNAUTHORIZED };
    }
    if (this.state.escrows.has(campaignId)) {
      return { ok: false, value: this.ERR_ESCROW_NOT_FOUND }; // In code, it's err if exists
    }
    if (expiryBlock <= this.state.blockHeight) {
      return { ok: false, value: this.ERR_CAMPAIGN_EXPIRED };
    }
    if (metadata.length > this.MAX_METADATA_LEN) {
      return { ok: false, value: this.ERR_METADATA_TOO_LONG };
    }
    this.state.escrows.set(campaignId, {
      recipient,
      totalLocked: 0,
      released: false,
      releaseConditionsMet: false,
      expiryBlock,
      metadata,
      admin: caller,
      paused: false,
    });
    return { ok: true, value: true };
  }

  lockFunds(
    caller: string,
    campaignId: string,
    amount: number
  ): ClarityResponse<boolean> {
    if (!this.checkAmount(amount)) {
      return { ok: false, value: this.ERR_INVALID_AMOUNT };
    }
    const escrow = this.state.escrows.get(campaignId);
    if (!escrow) {
      return { ok: false, value: this.ERR_ESCROW_NOT_FOUND };
    }
    if (escrow.paused) {
      return { ok: false, value: this.ERR_PAUSED };
    }
    if (escrow.released) {
      return { ok: false, value: this.ERR_ESCROW_ALREADY_RELEASED };
    }
    if (this.state.blockHeight >= escrow.expiryBlock) {
      return { ok: false, value: this.ERR_CAMPAIGN_EXPIRED };
    }
    // Simulate STX transfer success
    escrow.totalLocked += amount;
    this.state.escrows.set(campaignId, escrow);
    const donationKey = `${campaignId}-${caller}`;
    this.state.donations.set(donationKey, {
      amount,
      timestamp: this.state.blockHeight,
      refunded: false,
    });
    const appendResult = this.appendDonor(campaignId, caller);
    if (!appendResult.ok) {
      return appendResult;
    }
    this.updateTotalDonated(caller, amount);
    return { ok: true, value: true };
  }

  releaseFunds(caller: string, campaignId: string): ClarityResponse<boolean> {
    const escrow = this.state.escrows.get(campaignId);
    if (!escrow) {
      return { ok: false, value: this.ERR_ESCROW_NOT_FOUND };
    }
    if (!this.isAdmin(campaignId, caller)) {
      return { ok: false, value: this.ERR_UNAUTHORIZED };
    }
    if (escrow.released) {
      return { ok: false, value: this.ERR_ESCROW_ALREADY_RELEASED };
    }
    if (!escrow.releaseConditionsMet) {
      return { ok: false, value: this.ERR_ESCROW_NOT_RELEASABLE };
    }
    // Simulate balance check and transfer
    if (escrow.totalLocked === 0) {
      return { ok: false, value: this.ERR_INSUFFICIENT_FUNDS };
    }
    escrow.released = true;
    this.state.escrows.set(campaignId, escrow);
    return { ok: true, value: true };
  }

  refundDonor(
    caller: string,
    campaignId: string,
    donor: string
  ): ClarityResponse<boolean> {
    const escrow = this.state.escrows.get(campaignId);
    if (!escrow) {
      return { ok: false, value: this.ERR_ESCROW_NOT_FOUND };
    }
    if (! (caller === donor || this.isAdmin(campaignId, caller))) {
      return { ok: false, value: this.ERR_UNAUTHORIZED };
    }
    if (escrow.released) {
      return { ok: false, value: this.ERR_ESCROW_ALREADY_RELEASED };
    }
    const donationKey = `${campaignId}-${donor}`;
    const donation = this.state.donations.get(donationKey);
    if (!donation) {
      return { ok: false, value: this.ERR_ESCROW_NOT_FOUND };
    }
    if (donation.refunded) {
      return { ok: false, value: this.ERR_ALREADY_REFUNDED };
    }
    // Simulate transfer
    donation.refunded = true;
    this.state.donations.set(donationKey, donation);
    escrow.totalLocked -= donation.amount;
    this.state.escrows.set(campaignId, escrow);
    return { ok: true, value: true };
  }

  setReleaseConditionsMet(
    caller: string,
    campaignId: string,
    met: boolean
  ): ClarityResponse<boolean> {
    const escrow = this.state.escrows.get(campaignId);
    if (!escrow) {
      return { ok: false, value: this.ERR_ESCROW_NOT_FOUND };
    }
    if (!this.isAdmin(campaignId, caller)) {
      return { ok: false, value: this.ERR_UNAUTHORIZED };
    }
    escrow.releaseConditionsMet = met;
    this.state.escrows.set(campaignId, escrow);
    return { ok: true, value: true };
  }

  pauseEscrow(caller: string, campaignId: string): ClarityResponse<boolean> {
    const escrow = this.state.escrows.get(campaignId);
    if (!escrow) {
      return { ok: false, value: this.ERR_ESCROW_NOT_FOUND };
    }
    if (!this.isAdmin(campaignId, caller)) {
      return { ok: false, value: this.ERR_UNAUTHORIZED };
    }
    escrow.paused = true;
    this.state.escrows.set(campaignId, escrow);
    return { ok: true, value: true };
  }

  unpauseEscrow(caller: string, campaignId: string): ClarityResponse<boolean> {
    const escrow = this.state.escrows.get(campaignId);
    if (!escrow) {
      return { ok: false, value: this.ERR_ESCROW_NOT_FOUND };
    }
    if (!this.isAdmin(campaignId, caller)) {
      return { ok: false, value: this.ERR_UNAUTHORIZED };
    }
    escrow.paused = false;
    this.state.escrows.set(campaignId, escrow);
    return { ok: true, value: true };
  }

  updateMetadata(
    caller: string,
    campaignId: string,
    newMetadata: string
  ): ClarityResponse<boolean> {
    const escrow = this.state.escrows.get(campaignId);
    if (!escrow) {
      return { ok: false, value: this.ERR_ESCROW_NOT_FOUND };
    }
    if (!this.isAdmin(campaignId, caller)) {
      return { ok: false, value: this.ERR_UNAUTHORIZED };
    }
    if (newMetadata.length > this.MAX_METADATA_LEN) {
      return { ok: false, value: this.ERR_METADATA_TOO_LONG };
    }
    escrow.metadata = newMetadata;
    this.state.escrows.set(campaignId, escrow);
    return { ok: true, value: true };
  }

  transferAdmin(
    caller: string,
    campaignId: string,
    newAdmin: string
  ): ClarityResponse<boolean> {
    const escrow = this.state.escrows.get(campaignId);
    if (!escrow) {
      return { ok: false, value: this.ERR_ESCROW_NOT_FOUND };
    }
    if (!this.isAdmin(campaignId, caller)) {
      return { ok: false, value: this.ERR_UNAUTHORIZED };
    }
    escrow.admin = newAdmin;
    this.state.escrows.set(campaignId, escrow);
    return { ok: true, value: true };
  }

  getEscrowDetails(campaignId: string): ClarityResponse<EscrowRecord | null> {
    return { ok: true, value: this.state.escrows.get(campaignId) ?? null };
  }

  getDonationDetails(
    campaignId: string,
    donor: string
  ): ClarityResponse<DonationRecord | null> {
    const donationKey = `${campaignId}-${donor}`;
    return { ok: true, value: this.state.donations.get(donationKey) ?? null };
  }

  getDonorList(campaignId: string): ClarityResponse<string[] | number> {
    const donors = this.state.donorLists.get(campaignId);
    return donors ? { ok: true, value: donors } : { ok: false, value: this.ERR_ESCROW_NOT_FOUND };
  }

  getTotalDonatedBy(donor: string): ClarityResponse<number> {
    return { ok: true, value: this.state.totalDonatedByDonor.get(donor) ?? 0 };
  }

  isEscrowPaused(campaignId: string): ClarityResponse<boolean> {
    const escrow = this.state.escrows.get(campaignId);
    return { ok: true, value: escrow ? escrow.paused : false };
  }

  getEscrowBalance(campaignId: string): ClarityResponse<number> {
    const escrow = this.state.escrows.get(campaignId);
    return escrow ? { ok: true, value: escrow.totalLocked } : { ok: false, value: this.ERR_ESCROW_NOT_FOUND };
  }
}

// Test setup
const accounts = {
  deployer: "deployer",
  admin: "wallet_1",
  donor1: "wallet_2",
  donor2: "wallet_3",
  recipient: "wallet_4",
};

describe("DonationEscrow Contract", () => {
  let contract: DonationEscrowMock;

  beforeEach(() => {
    contract = new DonationEscrowMock();
  });

  it("should allow owner to create escrow", () => {
    const result = contract.createEscrow(
      accounts.deployer,
      "campaign-1",
      accounts.recipient,
      200,
      "Test metadata"
    );
    expect(result).toEqual({ ok: true, value: true });

    const details = contract.getEscrowDetails("campaign-1");
    expect(details).toEqual({
      ok: true,
      value: expect.objectContaining({
        recipient: accounts.recipient,
        totalLocked: 0,
        released: false,
        paused: false,
      }),
    });
  });

  it("should prevent non-owner from creating escrow", () => {
    const result = contract.createEscrow(
      accounts.donor1,
      "campaign-1",
      accounts.recipient,
      200,
      "Test metadata"
    );
    expect(result).toEqual({ ok: false, value: 100 });
  });

  it("should allow donor to lock funds", () => {
    contract.createEscrow(
      accounts.deployer,
      "campaign-1",
      accounts.recipient,
      200,
      "Test metadata"
    );

    const lockResult = contract.lockFunds(accounts.donor1, "campaign-1", 1000);
    expect(lockResult).toEqual({ ok: true, value: true });

    const balance = contract.getEscrowBalance("campaign-1");
    expect(balance).toEqual({ ok: true, value: 1000 });

    const totalDonated = contract.getTotalDonatedBy(accounts.donor1);
    expect(totalDonated).toEqual({ ok: true, value: 1000 });
  });

  it("should prevent locking funds in paused escrow", () => {
    contract.createEscrow(
      accounts.deployer,
      "campaign-1",
      accounts.recipient,
      200,
      "Test metadata"
    );
    contract.pauseEscrow(accounts.deployer, "campaign-1");

    const lockResult = contract.lockFunds(accounts.donor1, "campaign-1", 1000);
    expect(lockResult).toEqual({ ok: false, value: 106 });
  });

  it("should allow admin to release funds when conditions met", () => {
    contract.createEscrow(
      accounts.deployer,
      "campaign-1",
      accounts.recipient,
      200,
      "Test metadata"
    );
    contract.lockFunds(accounts.donor1, "campaign-1", 1000);
    contract.setReleaseConditionsMet(accounts.deployer, "campaign-1", true);

    const releaseResult = contract.releaseFunds(accounts.deployer, "campaign-1");
    expect(releaseResult).toEqual({ ok: true, value: true });

    const details = contract.getEscrowDetails("campaign-1");
    expect(details.value?.released).toBe(true);
  });

  it("should prevent release if conditions not met", () => {
    contract.createEscrow(
      accounts.deployer,
      "campaign-1",
      accounts.recipient,
      200,
      "Test metadata"
    );
    contract.lockFunds(accounts.donor1, "campaign-1", 1000);

    const releaseResult = contract.releaseFunds(accounts.deployer, "campaign-1");
    expect(releaseResult).toEqual({ ok: false, value: 104 });
  });

  it("should allow donor to refund themselves", () => {
    contract.createEscrow(
      accounts.deployer,
      "campaign-1",
      accounts.recipient,
      200,
      "Test metadata"
    );
    contract.lockFunds(accounts.donor1, "campaign-1", 1000);

    const refundResult = contract.refundDonor(accounts.donor1, "campaign-1", accounts.donor1);
    expect(refundResult).toEqual({ ok: true, value: true });

    const balance = contract.getEscrowBalance("campaign-1");
    expect(balance).toEqual({ ok: true, value: 0 });

    const donation = contract.getDonationDetails("campaign-1", accounts.donor1);
    expect(donation.value?.refunded).toBe(true);
  });

  it("should prevent refund after release", () => {
    contract.createEscrow(
      accounts.deployer,
      "campaign-1",
      accounts.recipient,
      200,
      "Test metadata"
    );
    contract.lockFunds(accounts.donor1, "campaign-1", 1000);
    contract.setReleaseConditionsMet(accounts.deployer, "campaign-1", true);
    contract.releaseFunds(accounts.deployer, "campaign-1");

    const refundResult = contract.refundDonor(accounts.donor1, "campaign-1", accounts.donor1);
    expect(refundResult).toEqual({ ok: false, value: 103 });
  });

  it("should handle max donors limit", () => {
    contract.createEscrow(
      accounts.deployer,
      "campaign-1",
      accounts.recipient,
      200,
      "Test metadata"
    );

    // Fill up to max-1
    for (let i = 0; i < 99; i++) {
      contract.lockFunds(`donor_${i}`, "campaign-1", 10);
    }

    const lock99 = contract.lockFunds("donor_99", "campaign-1", 10);
    expect(lock99).toEqual({ ok: true, value: true });

    const lock100 = contract.lockFunds("donor_100", "campaign-1", 10);
    expect(lock100).toEqual({ ok: false, value: 111 });
  });

  it("should update metadata by admin", () => {
    contract.createEscrow(
      accounts.deployer,
      "campaign-1",
      accounts.recipient,
      200,
      "Old metadata"
    );

    const updateResult = contract.updateMetadata(accounts.deployer, "campaign-1", "New metadata");
    expect(updateResult).toEqual({ ok: true, value: true });

    const details = contract.getEscrowDetails("campaign-1");
    expect(details.value?.metadata).toBe("New metadata");
  });

  it("should transfer admin role", () => {
    contract.createEscrow(
      accounts.deployer,
      "campaign-1",
      accounts.recipient,
      200,
      "Test metadata"
    );

    const transferResult = contract.transferAdmin(accounts.deployer, "campaign-1", accounts.admin);
    expect(transferResult).toEqual({ ok: true, value: true });

    const details = contract.getEscrowDetails("campaign-1");
    expect(details.value?.admin).toBe(accounts.admin);
  });

  it("should prevent expired campaign from locking funds", () => {
    contract.createEscrow(
      accounts.deployer,
      "campaign-1",
      accounts.recipient,
      101, // Expiry soon
      "Test metadata"
    );
    contract.advanceBlock(); // Now block 101

    const lockResult = contract.lockFunds(accounts.donor1, "campaign-1", 1000);
    expect(lockResult).toEqual({ ok: false, value: 108 });
  });
});