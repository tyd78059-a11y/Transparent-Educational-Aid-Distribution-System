# 📚 Transparent Educational Aid Distribution System

Welcome to a decentralized solution for distributing educational aid transparently using the Stacks blockchain! This project ensures donations for educational purposes reach online learning platforms without intermediaries, with full transparency and accountability.

## ✨ Features

- 💸 **Direct Donations**: Donors send funds directly to specific campaigns for students or platforms.
- 🔍 **Transparency**: All transactions and fund allocations are publicly verifiable on the blockchain.
- 🏫 **Recipient Verification**: Ensures only verified students or platforms receive funds.
- 📊 **Campaign Tracking**: Monitor donation campaigns, including total funds raised and disbursed.
- 🔐 **Secure Fund Management**: Funds are locked in escrow until conditions are met.
- 🧾 **Immutable Records**: Every donation and disbursement is recorded immutably.
- 🚫 **No Intermediaries**: Eliminates middlemen to reduce costs and ensure full delivery of funds.
- ✅ **Automated Disbursement**: Smart contracts automate payouts when conditions are met.

## 🛠 How It Works

### For Donors
1. Browse active educational campaigns (e.g., student scholarships, platform subscriptions).
2. Donate STX to a specific campaign using the `donate-to-campaign` function.
3. Track your donation’s allocation and usage via the blockchain.

### For Recipients (Students/Platforms)
1. Register as a verified recipient using the `register-recipient` function.
2. Create a campaign with specific funding goals and conditions.
3. Receive funds automatically when campaign conditions are met.

### For Verifiers
1. Use `get-campaign-details` to view campaign progress and fund allocation.
2. Verify recipient legitimacy with `verify-recipient`.
3. Check immutable donation records via `get-donation-details`.

## 📜 Smart Contracts

This project uses 8 Clarity smart contracts to manage the system:

1. **CampaignManager.clar**: Handles creation, updating, and closing of donation campaigns.
2. **DonationEscrow.clar**: Manages funds in escrow, releasing them when conditions are met.
3. **RecipientRegistry.clar**: Stores and verifies recipient details (students or platforms).
4. **DonationTracker.clar**: Tracks all donations and their allocation to campaigns.
5. **VerificationOracle.clar**: Manages off-chain verification of recipients (e.g., student enrollment).
6. **FundDisbursement.clar**: Automates fund disbursement to verified recipients.
7. **TransparencyLog.clar**: Maintains an immutable log of all transactions and actions.
8. **AccessControl.clar**: Manages permissions for admins, verifiers, and recipients.

### Contract Details

#### 1. CampaignManager.clar
- **Purpose**: Manages donation campaigns.
- **Functions**:
  - `create-campaign`: Initializes a new campaign with a funding goal and recipient.
  - `update-campaign-status`: Updates campaign status (e.g., active, closed).
  - `get-campaign-details`: Retrieves campaign details (goal, raised amount, recipient).

#### 2. DonationEscrow.clar
- **Purpose**: Holds donations in escrow until conditions are met.
- **Functions**:
  - `lock-funds`: Locks donated STX for a specific campaign.
  - `release-funds`: Releases funds to the recipient upon verification.
  - `refund-donor`: Refunds donors if the campaign fails.

#### 3. RecipientRegistry.clar
- **Purpose**: Manages recipient registration and verification.
- **Functions**:
  - `register-recipient`: Registers a student or platform with a unique ID.
  - `verify-recipient`: Confirms recipient eligibility (e.g., student enrollment).
  - `get-recipient-details`: Retrieves recipient information.

#### 4. DonationTracker.clar
- **Purpose**: Tracks all donations for transparency.
- **Functions**:
  - `record-donation`: Logs a donation with donor, amount, and campaign ID.
  - `get-donation-details`: Retrieves donation history for a campaign or donor.

#### 5. VerificationOracle.clar
- **Purpose**: Integrates off-chain verification for recipients.
- **Functions**:
  - `submit-verification`: Submits verification data (e.g., proof of enrollment).
  - `validate-verification`: Validates submitted data by authorized verifiers.

#### 6. FundDisbursement.clar
- **Purpose**: Automates fund disbursement to recipients.
- **Functions**:
  - `disburse-funds`: Transfers funds to verified recipients.
  - `schedule-disbursement`: Schedules recurring payouts for platforms.

#### 7. TransparencyLog.clar
- **Purpose**: Logs all actions for public transparency.
- **Functions**:
  - `log-action`: Records any system action (e.g., donation, disbursement).
  - `get-log`: Retrieves the immutable log for auditing.

#### 8. AccessControl.clar
- **Purpose**: Manages roles and permissions.
- **Functions**:
  - `assign-role`: Assigns roles (admin, verifier, recipient).
  - `restrict-access`: Restricts sensitive functions to authorized roles.

## 🚀 Getting Started

### Prerequisites
- Stacks blockchain environment (testnet or mainnet).
- Clarity development tools (e.g., Clarinet).
- STX wallet for transactions.

### Installation
1. Clone this repository.
2. Install Clarinet: `npm install -g @stacks/clarinet`.
3. Deploy contracts using Clarinet: `clarinet deploy`.
4. Interact with contracts via the Stacks wallet or custom frontend.

### Example Usage
```clarity
;; Register a recipient
(contract-call? .RecipientRegistry register-recipient "student-id-123" "Alice Smith")

;; Create a campaign
(contract-call? .CampaignManager create-campaign "scholarship-001" u1000000 "student-id-123")

;; Donate to a campaign
(contract-call? .DonationTracker record-donation "scholarship-001" u50000)

;; Verify recipient
(contract-call? .VerificationOracle submit-verification "student-id-123" "enrollment-proof")

;; Disburse funds
(contract-call? .FundDisbursement disburse-funds "scholarship-001")
```

## 🧪 Testing
- Use Clarinet to run unit tests: `clarinet test`.
- Simulate donation flows and recipient verification in the testnet.

## 🌟 Why This Matters
This system solves real-world problems by:
- Eliminating intermediaries, reducing costs and delays.
- Ensuring donations reach intended recipients (students or platforms).
- Providing transparency through immutable blockchain records.
- Supporting online education by funding subscriptions or resources.

## 📝 License
MIT License. 