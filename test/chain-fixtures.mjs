// Deterministic Solana v3 / Bitcoin v4 invitation fixtures: public test-network terms only.
// Each canonical `code` was produced by the desktop program's reference codecs and is asserted
// byte-for-byte by the site codec tests (wire-format parity).

export const CHAIN_FIXTURES = {
  "solDevnetSol": {
    "invite": {
      "kind": "no1d-swap-invitation",
      "v": 3,
      "chain": "solana",
      "network": "devnet",
      "asset": "SOL",
      "mint": null,
      "program": "ARqHxcFBbMSrVxATrVvrbjvBwGJHAyzBYzqYSaNun4fY",
      "contract_version": 2,
      "noid_micronoid": "5000000",
      "sol_amount_units": "1000000",
      "bob_noid": "o1l4c9z95mrhks4rfs096n345yr64yc0gcj08wssh9j0lnkjmkwzgq9l0tyq",
      "bob_sol": "46GfzVJbfd55m32yMH9yY2cSyiLBv1QusEoDdFpueLWX"
    },
    "code": "no1dinv1:eyJraW5kIjoibm8xZC1zd2FwLWludml0YXRpb24iLCJ2IjozLCJjaGFpbiI6InNvbGFuYSIsIm5ldHdvcmsiOiJkZXZuZXQiLCJhc3NldCI6IlNPTCIsIm1pbnQiOm51bGwsInByb2dyYW0iOiJBUnFIeGNGQmJNU3JWeEFUclZ2cmJqdkJ3R0pIQXl6Qll6cVlTYU51bjRmWSIsImNvbnRyYWN0X3ZlcnNpb24iOjIsIm5vaWRfbWljcm9ub2lkIjoiNTAwMDAwMCIsInNvbF9hbW91bnRfdW5pdHMiOiIxMDAwMDAwIiwiYm9iX25vaWQiOiJvMWw0Yzl6OTVtcmhrczRyZnMwOTZuMzQ1eXI2NHljMGdjajA4d3NzaDlqMGxua2pta3d6Z3E5bDB0eXEiLCJib2Jfc29sIjoiNDZHZnpWSmJmZDU1bTMyeU1IOXlZMmNTeWlMQnYxUXVzRW9EZEZwdWVMV1gifUkc1TM"
  },
  "solDevnetUsdc": {
    "invite": {
      "kind": "no1d-swap-invitation",
      "v": 3,
      "chain": "solana",
      "network": "devnet",
      "asset": "USDC",
      "mint": "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
      "program": "ARqHxcFBbMSrVxATrVvrbjvBwGJHAyzBYzqYSaNun4fY",
      "contract_version": 2,
      "noid_micronoid": "12500000",
      "sol_amount_units": "10000000",
      "bob_noid": "o19fdf0h4u9kug5zn7jxg45t5s0xuh7mq87vur3ys8zksjjv0wylgslwtsck",
      "bob_sol": "5vYXtg6XBNr8agSqnsVzxLqiwpEVY4oc2pX2e83tZXGp"
    },
    "code": "no1dinv1:eyJraW5kIjoibm8xZC1zd2FwLWludml0YXRpb24iLCJ2IjozLCJjaGFpbiI6InNvbGFuYSIsIm5ldHdvcmsiOiJkZXZuZXQiLCJhc3NldCI6IlVTREMiLCJtaW50IjoiNHpNTUM5c3J0NVJpNVgxNEdBZ1hoYUhpaTNHblBBRUVSWVBKZ1pKRG5jRFUiLCJwcm9ncmFtIjoiQVJxSHhjRkJiTVNyVnhBVHJWdnJianZCd0dKSEF5ekJZenFZU2FOdW40ZlkiLCJjb250cmFjdF92ZXJzaW9uIjoyLCJub2lkX21pY3Jvbm9pZCI6IjEyNTAwMDAwIiwic29sX2Ftb3VudF91bml0cyI6IjEwMDAwMDAwIiwiYm9iX25vaWQiOiJvMTlmZGYwaDR1OWt1ZzV6bjdqeGc0NXQ1czB4dWg3bXE4N3Z1cjN5czh6a3NqanYwd3lsZ3Nsd3RzY2siLCJib2Jfc29sIjoiNXZZWHRnNlhCTnI4YWdTcW5zVnp4THFpd3BFVlk0b2MycFgyZTgzdFpYR3AifYfVAhk"
  },
  "solLocalnetSol": {
    "invite": {
      "kind": "no1d-swap-invitation",
      "v": 3,
      "chain": "solana",
      "network": "localnet",
      "asset": "SOL",
      "mint": null,
      "program": "7YSKjWjZ4bLYhFLzGDRTvK4KZxPLNPpwJ852nbigzej8",
      "contract_version": 2,
      "noid_micronoid": "2000000",
      "sol_amount_units": "2000000",
      "bob_noid": "o167jk0cnnmczv5pwr7mj6v0kfyjg7dtc7fx8rwstvwj7tmdmzt62qdewg2j",
      "bob_sol": "EQLQiCtuM1vPgS2LPLV9ymATTaYDJ1Uop8EmeBKZYfRs"
    },
    "code": "no1dinv1:eyJraW5kIjoibm8xZC1zd2FwLWludml0YXRpb24iLCJ2IjozLCJjaGFpbiI6InNvbGFuYSIsIm5ldHdvcmsiOiJsb2NhbG5ldCIsImFzc2V0IjoiU09MIiwibWludCI6bnVsbCwicHJvZ3JhbSI6IjdZU0tqV2paNGJMWWhGTHpHRFJUdks0S1p4UExOUHB3Sjg1Mm5iaWd6ZWo4IiwiY29udHJhY3RfdmVyc2lvbiI6Miwibm9pZF9taWNyb25vaWQiOiIyMDAwMDAwIiwic29sX2Ftb3VudF91bml0cyI6IjIwMDAwMDAiLCJib2Jfbm9pZCI6Im8xNjdqazBjbm5tY3p2NXB3cjdtajZ2MGtmeWpnN2R0YzdmeDhyd3N0dndqN3RtZG16dDYycWRld2cyaiIsImJvYl9zb2wiOiJFUUxRaUN0dU0xdlBnUzJMUExWOXltQVRUYVlESjFVb3A4RW1lQktaWWZScyJ9X42T3w"
  },
  "btcSignet": {
    "invite": {
      "kind": "no1d-swap-invitation",
      "v": 4,
      "chain": "bitcoin",
      "network": "signet",
      "contract_version": 1,
      "noid_micronoid": "5000000",
      "btc_sats": "100000",
      "bob_noid": "o1vdnxl3xq7xmufpvx3mdrjengsegumj2w37yn6kd7wf75pttll5rqrlmuv9",
      "bob_btc_pubkey": "03c4a62b1acf41a1a7c7446f139482a1ea31eb395bd317f3f7e032e7a7b5fee2a6"
    },
    "code": "no1dinv1:eyJraW5kIjoibm8xZC1zd2FwLWludml0YXRpb24iLCJ2Ijo0LCJjaGFpbiI6ImJpdGNvaW4iLCJuZXR3b3JrIjoic2lnbmV0IiwiY29udHJhY3RfdmVyc2lvbiI6MSwibm9pZF9taWNyb25vaWQiOiI1MDAwMDAwIiwiYnRjX3NhdHMiOiIxMDAwMDAiLCJib2Jfbm9pZCI6Im8xdmRueGwzeHE3eG11ZnB2eDNtZHJqZW5nc2VndW1qMnczN3luNmtkN3dmNzVwdHRsbDVycXJsbXV2OSIsImJvYl9idGNfcHVia2V5IjoiMDNjNGE2MmIxYWNmNDFhMWE3Yzc0NDZmMTM5NDgyYTFlYTMxZWIzOTViZDMxN2YzZjdlMDMyZTdhN2I1ZmVlMmE2In0KMis7"
  },
  "btcRegtest": {
    "invite": {
      "kind": "no1d-swap-invitation",
      "v": 4,
      "chain": "bitcoin",
      "network": "regtest",
      "contract_version": 2,
      "noid_micronoid": "3000000",
      "btc_sats": "250000",
      "bob_noid": "o1yvgyd9d2vcmxf060gghs5q5kkllc8ns52xh6x6srl5dxkawvxm5smm7p0n",
      "bob_btc_pubkey": "03b3be0386b74155ba38e0db6cbdb7fbdba51ca61a32cd78bc984fa0e7fdb56e63"
    },
    "code": "no1dinv1:eyJraW5kIjoibm8xZC1zd2FwLWludml0YXRpb24iLCJ2Ijo0LCJjaGFpbiI6ImJpdGNvaW4iLCJuZXR3b3JrIjoicmVndGVzdCIsImNvbnRyYWN0X3ZlcnNpb24iOjIsIm5vaWRfbWljcm9ub2lkIjoiMzAwMDAwMCIsImJ0Y19zYXRzIjoiMjUwMDAwIiwiYm9iX25vaWQiOiJvMXl2Z3lkOWQydmNteGYwNjBnZ2hzNXE1a2tsbGM4bnM1MnhoNng2c3JsNWR4a2F3dnhtNXNtbTdwMG4iLCJib2JfYnRjX3B1YmtleSI6IjAzYjNiZTAzODZiNzQxNTViYTM4ZTBkYjZjYmRiN2ZiZGJhNTFjYTYxYTMyY2Q3OGJjOTg0ZmEwZTdmZGI1NmU2MyJ9qdZ35w"
  }
};

export const CHAIN_EXTRAS = {
  "offCurveSol": "Emw7qc3V3tKg625cs3eYPoy79LBnG4utBRVY5t2RrNkK",
  "bobNoidSample": "o126lwq4pp9p8nvtfrz6s4wh807yn0g7evmha0fls7teh37u6d5kusm8rzrf",
  "program": "AYzeCkPBE9aUsdBsJevq4LjAsFc41DWjANDnEw57gNUR"
};
