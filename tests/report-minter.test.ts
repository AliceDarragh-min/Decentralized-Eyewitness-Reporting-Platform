import { describe, it, expect, beforeEach } from "vitest";
import { stringAsciiCV, uintCV } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_IPFS_HASH = 101;
const ERR_INVALID_GEO_DATA = 102;
const ERR_INVALID_USER_ID = 104;
const ERR_REPORT_ALREADY_EXISTS = 105;
const ERR_REPORT_NOT_FOUND = 106;
const ERR_AUTHORITY_NOT_VERIFIED = 109;
const ERR_INVALID_METADATA = 110;
const ERR_INVALID_CATEGORY = 111;
const ERR_INVALID_URGENCY = 112;
const ERR_INVALID_LOCATION_PRECISION = 113;
const ERR_INVALID_REPORT_TYPE = 114;
const ERR_INVALID_EXPIRY = 115;
const ERR_INVALID_FEE = 116;
const ERR_MAX_REPORTS_EXCEEDED = 117;
const ERR_INVALID_UPDATE_PARAM = 118;
const ERR_INVALID_PRINCIPAL = 120;

interface Report {
  submitter: string;
  ipfsHash: string;
  geoData: string;
  timestamp: number;
  views: number;
  validated: boolean;
  metadata: string;
  category: string;
  urgency: number;
  locationPrecision: number;
  reportType: string;
  expiry: number;
}

interface ReportUpdate {
  updateIpfsHash: string;
  updateGeoData: string;
  updateTimestamp: number;
  updater: string;
}

type Result<T> = { ok: true; value: T } | { ok: false; value: number };

class ReportMinterMock {
  state: {
    nextReportId: number;
    maxReports: number;
    submissionFee: number;
    authorityContract: string | null;
    reports: Map<number, Report>;
    reportUpdates: Map<number, ReportUpdate>;
    reportsByHash: Map<string, number>;
  } = {
    nextReportId: 0,
    maxReports: 100000,
    submissionFee: 500,
    authorityContract: null,
    reports: new Map(),
    reportUpdates: new Map(),
    reportsByHash: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1TEST";
  stxTransfers: Array<{ amount: number; from: string; to: string | null }> = [];

  constructor() {
    this.reset();
  }

  reset(): void {
    this.state = {
      nextReportId: 0,
      maxReports: 100000,
      submissionFee: 500,
      authorityContract: null,
      reports: new Map(),
      reportUpdates: new Map(),
      reportsByHash: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1TEST";
    this.stxTransfers = [];
  }

  setAuthorityContract(contractPrincipal: string): Result<boolean> {
    if (contractPrincipal === "SP000000000000000000002Q6VF78") {
      return { ok: false, value: ERR_INVALID_PRINCIPAL };
    }
    if (this.state.authorityContract !== null) {
      return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };
    }
    this.state.authorityContract = contractPrincipal;
    return { ok: true, value: true };
  }

  setMaxReports(newMax: number): Result<boolean> {
    if (newMax <= 0) return { ok: false, value: ERR_INVALID_UPDATE_PARAM };
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };
    this.state.maxReports = newMax;
    return { ok: true, value: true };
  }

  setSubmissionFee(newFee: number): Result<boolean> {
    if (newFee < 0) return { ok: false, value: ERR_INVALID_FEE };
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };
    this.state.submissionFee = newFee;
    return { ok: true, value: true };
  }

  submitReport(
    userId: number,
    ipfsHash: string,
    geoData: string,
    metadata: string,
    category: string,
    urgency: number,
    locationPrecision: number,
    reportType: string,
    expiry: number
  ): Result<number> {
    if (this.state.nextReportId >= this.state.maxReports) return { ok: false, value: ERR_MAX_REPORTS_EXCEEDED };
    if (userId <= 0) return { ok: false, value: ERR_INVALID_USER_ID };
    if (!ipfsHash || ipfsHash.length > 64) return { ok: false, value: ERR_INVALID_IPFS_HASH };
    if (!geoData || geoData.length > 32) return { ok: false, value: ERR_INVALID_GEO_DATA };
    if (metadata.length > 256) return { ok: false, value: ERR_INVALID_METADATA };
    if (!category || category.length > 32) return { ok: false, value: ERR_INVALID_CATEGORY };
    if (urgency < 1 || urgency > 10) return { ok: false, value: ERR_INVALID_URGENCY };
    if (locationPrecision < 1 || locationPrecision > 100) return { ok: false, value: ERR_INVALID_LOCATION_PRECISION };
    if (!["eyewitness", "news", "disaster"].includes(reportType)) return { ok: false, value: ERR_INVALID_REPORT_TYPE };
    if (expiry <= this.blockHeight) return { ok: false, value: ERR_INVALID_EXPIRY };
    if (this.state.reportsByHash.has(ipfsHash)) return { ok: false, value: ERR_REPORT_ALREADY_EXISTS };
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };

    this.stxTransfers.push({ amount: this.state.submissionFee, from: this.caller, to: this.state.authorityContract });

    const id: number = this.state.nextReportId;
    const report: Report = {
      submitter: this.caller,
      ipfsHash,
      geoData,
      timestamp: this.blockHeight,
      views: 0,
      validated: false,
      metadata,
      category,
      urgency,
      locationPrecision,
      reportType,
      expiry,
    };
    this.state.reports.set(id, report);
    this.state.reportsByHash.set(ipfsHash, id);
    this.state.nextReportId++;
    return { ok: true, value: id };
  }

  getReport(id: number): Report | undefined {
    return this.state.reports.get(id);
  }

  updateReport(id: number, updateIpfsHash: string, updateGeoData: string): Result<boolean> {
    const report = this.state.reports.get(id);
    if (!report) return { ok: false, value: ERR_REPORT_NOT_FOUND };
    if (report.submitter !== this.caller) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (!updateIpfsHash || updateIpfsHash.length > 64) return { ok: false, value: ERR_INVALID_IPFS_HASH };
    if (!updateGeoData || updateGeoData.length > 32) return { ok: false, value: ERR_INVALID_GEO_DATA };
    if (this.state.reportsByHash.has(updateIpfsHash) && this.state.reportsByHash.get(updateIpfsHash) !== id) {
      return { ok: false, value: ERR_REPORT_ALREADY_EXISTS };
    }

    const updated: Report = {
      ...report,
      ipfsHash: updateIpfsHash,
      geoData: updateGeoData,
      timestamp: this.blockHeight,
    };
    this.state.reports.set(id, updated);
    this.state.reportsByHash.delete(report.ipfsHash);
    this.state.reportsByHash.set(updateIpfsHash, id);
    this.state.reportUpdates.set(id, {
      updateIpfsHash,
      updateGeoData,
      updateTimestamp: this.blockHeight,
      updater: this.caller,
    });
    return { ok: true, value: true };
  }

  incrementViews(id: number): Result<boolean> {
    const report = this.state.reports.get(id);
    if (!report) return { ok: false, value: ERR_REPORT_NOT_FOUND };
    const updated: Report = { ...report, views: report.views + 1 };
    this.state.reports.set(id, updated);
    return { ok: true, value: true };
  }

  setValidated(id: number, newValidated: boolean): Result<boolean> {
    const report = this.state.reports.get(id);
    if (!report) return { ok: false, value: ERR_REPORT_NOT_FOUND };
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };
    const updated: Report = { ...report, validated: newValidated };
    this.state.reports.set(id, updated);
    return { ok: true, value: true };
  }

  getReportCount(): Result<number> {
    return { ok: true, value: this.state.nextReportId };
  }

  checkReportExistence(hash: string): Result<boolean> {
    return { ok: true, value: this.state.reportsByHash.has(hash) };
  }
}

describe("ReportMinter", () => {
  let contract: ReportMinterMock;

  beforeEach(() => {
    contract = new ReportMinterMock();
    contract.reset();
  });

  it("submits a report successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.submitReport(
      1,
      "QmTestHash1234567890abcdef",
      "40.7128N74.0060W",
      "Test metadata",
      "news",
      5,
      50,
      "eyewitness",
      100
    );
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);

    const report = contract.getReport(0);
    expect(report?.ipfsHash).toBe("QmTestHash1234567890abcdef");
    expect(report?.geoData).toBe("40.7128N74.0060W");
    expect(report?.views).toBe(0);
    expect(report?.validated).toBe(false);
    expect(contract.stxTransfers).toEqual([{ amount: 500, from: "ST1TEST", to: "ST2TEST" }]);
  });

  it("rejects duplicate report hashes", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.submitReport(
      1,
      "QmTestHash1234567890abcdef",
      "40.7128N74.0060W",
      "Test metadata",
      "news",
      5,
      50,
      "eyewitness",
      100
    );
    const result = contract.submitReport(
      2,
      "QmTestHash1234567890abcdef",
      "41.8781N87.6298W",
      "Another metadata",
      "disaster",
      8,
      80,
      "news",
      200
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_REPORT_ALREADY_EXISTS);
  });

  it("rejects submission without authority contract", () => {
    const result = contract.submitReport(
      1,
      "QmTestHash1234567890abcdef",
      "40.7128N74.0060W",
      "Test metadata",
      "news",
      5,
      50,
      "eyewitness",
      100
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_AUTHORITY_NOT_VERIFIED);
  });

  it("rejects invalid ipfs hash", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.submitReport(
      1,
      "",
      "40.7128N74.0060W",
      "Test metadata",
      "news",
      5,
      50,
      "eyewitness",
      100
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_IPFS_HASH);
  });

  it("rejects invalid geo data", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.submitReport(
      1,
      "QmTestHash1234567890abcdef",
      "",
      "Test metadata",
      "news",
      5,
      50,
      "eyewitness",
      100
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_GEO_DATA);
  });

  it("rejects invalid report type", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.submitReport(
      1,
      "QmTestHash1234567890abcdef",
      "40.7128N74.0060W",
      "Test metadata",
      "news",
      5,
      50,
      "invalid",
      100
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_REPORT_TYPE);
  });

  it("updates a report successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.submitReport(
      1,
      "QmOldHash1234567890abcdef",
      "40.7128N74.0060W",
      "Test metadata",
      "news",
      5,
      50,
      "eyewitness",
      100
    );
    const result = contract.updateReport(0, "QmNewHash1234567890abcdef", "41.8781N87.6298W");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const report = contract.getReport(0);
    expect(report?.ipfsHash).toBe("QmNewHash1234567890abcdef");
    expect(report?.geoData).toBe("41.8781N87.6298W");
    const update = contract.state.reportUpdates.get(0);
    expect(update?.updateIpfsHash).toBe("QmNewHash1234567890abcdef");
    expect(update?.updateGeoData).toBe("41.8781N87.6298W");
    expect(update?.updater).toBe("ST1TEST");
  });

  it("rejects update for non-existent report", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.updateReport(99, "QmNewHash", "NewGeo");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_REPORT_NOT_FOUND);
  });

  it("rejects update by non-submitter", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.submitReport(
      1,
      "QmTestHash1234567890abcdef",
      "40.7128N74.0060W",
      "Test metadata",
      "news",
      5,
      50,
      "eyewitness",
      100
    );
    contract.caller = "ST3FAKE";
    const result = contract.updateReport(0, "QmNewHash", "NewGeo");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("increments views successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.submitReport(
      1,
      "QmTestHash1234567890abcdef",
      "40.7128N74.0060W",
      "Test metadata",
      "news",
      5,
      50,
      "eyewitness",
      100
    );
    const result = contract.incrementViews(0);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const report = contract.getReport(0);
    expect(report?.views).toBe(1);
  });

  it("sets validated successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.submitReport(
      1,
      "QmTestHash1234567890abcdef",
      "40.7128N74.0060W",
      "Test metadata",
      "news",
      5,
      50,
      "eyewitness",
      100
    );
    const result = contract.setValidated(0, true);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const report = contract.getReport(0);
    expect(report?.validated).toBe(true);
  });

  it("returns correct report count", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.submitReport(
      1,
      "QmHash1",
      "Geo1",
      "Meta1",
      "news",
      5,
      50,
      "eyewitness",
      100
    );
    contract.submitReport(
      2,
      "QmHash2",
      "Geo2",
      "Meta2",
      "disaster",
      8,
      80,
      "news",
      200
    );
    const result = contract.getReportCount();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(2);
  });

  it("checks report existence correctly", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.submitReport(
      1,
      "QmTestHash1234567890abcdef",
      "40.7128N74.0060W",
      "Test metadata",
      "news",
      5,
      50,
      "eyewitness",
      100
    );
    const result = contract.checkReportExistence("QmTestHash1234567890abcdef");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const result2 = contract.checkReportExistence("NonExistent");
    expect(result2.ok).toBe(true);
    expect(result2.value).toBe(false);
  });

  it("parses report parameters with Clarity types", () => {
    const ipfsHash = stringAsciiCV("QmTestHash1234567890abcdef");
    const geoData = stringAsciiCV("40.7128N74.0060W");
    const urgency = uintCV(5);
    expect(ipfsHash.value).toBe("QmTestHash1234567890abcdef");
    expect(geoData.value).toBe("40.7128N74.0060W");
    expect(urgency.value).toEqual(BigInt(5));
  });

  it("rejects report submission with max reports exceeded", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.state.maxReports = 1;
    contract.submitReport(
      1,
      "QmHash1",
      "Geo1",
      "Meta1",
      "news",
      5,
      50,
      "eyewitness",
      100
    );
    const result = contract.submitReport(
      2,
      "QmHash2",
      "Geo2",
      "Meta2",
      "disaster",
      8,
      80,
      "news",
      200
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_MAX_REPORTS_EXCEEDED);
  });

  it("sets authority contract successfully", () => {
    const result = contract.setAuthorityContract("ST2TEST");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.authorityContract).toBe("ST2TEST");
  });

  it("rejects invalid authority contract", () => {
    const result = contract.setAuthorityContract("SP000000000000000000002Q6VF78");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_PRINCIPAL);
  });

  it("sets submission fee successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.setSubmissionFee(1000);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.submissionFee).toBe(1000);
    contract.submitReport(
      1,
      "QmTestHash1234567890abcdef",
      "40.7128N74.0060W",
      "Test metadata",
      "news",
      5,
      50,
      "eyewitness",
      100
    );
    expect(contract.stxTransfers).toEqual([{ amount: 1000, from: "ST1TEST", to: "ST2TEST" }]);
  });

  it("rejects submission fee change without authority contract", () => {
    const result = contract.setSubmissionFee(1000);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_AUTHORITY_NOT_VERIFIED);
  });
});