# BugBounty

한 조직이 공개 버그바운티 프로그램을 운영하는 웹 앱입니다. 관리자가 프로그램과 보상표를 공개하면 연구자가 가입해 비공개 제보를 제출하고 진행 상황을 확인할 수 있습니다.

## 1차 기능

- 관리자가 제보 대상, 프로그램 정책, 심각도별 원화 보상 범위를 등록합니다. 제보는 접수 당시의 정책 버전과 연결됩니다.
- 연구자는 CVSS 3.1 기본 항목으로 자체 평가하고 증빙 이미지를 첨부할 수 있습니다. 서버에서 계산한 점수와 운영진 판정을 각각 표시합니다.
- 트리아지 담당자는 제보를 배정받고 상태·심각도를 변경하며, 제보자에게 답변하거나 내부 메모를 작성할 수 있습니다.
- 지급 담당자가 보상을 승인하면 지급 대기 상태가 됩니다. 승인한 담당자는 실제 송금 후 지급 완료 시각과 선택 입력인 거래 참조번호를 기록합니다.

## 개발 환경

Node.js 24와 Docker Compose v2가 필요합니다. 앱은 PostgreSQL을 사용합니다.

```sh
cp .env.example .env.local
docker compose --profile mail up -d --wait db mail
npm ci
npm run db:migrate
npm run dev
```

메일 미리보기는 로컬 Mailpit 받은편지함에서 확인합니다. 웹 앱의 로그인·가입 링크에 쓰는 호스트가 `APP_URL`과 일치해야 합니다. 메일 인증 링크를 같은 브라우저에서 열고, 별도 기기에서는 비밀번호 재설정을 사용해 이메일 소유를 확인할 수 있습니다.

이메일을 인증한 계정에 운영 권한을 지정합니다. `admin`은 프로그램 관리, 트리아지와 지급을 담당할 수 있습니다. `triage`와 `finance`를 사용하면 역할을 나눌 수 있습니다.

```sh
node --env-file=.env.local scripts/grant-role.mjs 'operator@example.test' admin
```

## 검증

```sh
npm run lint
npm run typecheck
npm run build
docker compose exec db createdb -U bugbounty bugbounty_ci
TEST_DATABASE_URL=postgresql://bugbounty:bugbounty_dev@127.0.0.1:55432/bugbounty_ci npm test
```

테스트는 전용 DB에 마이그레이션과 샘플 데이터를 적용합니다. 개발 또는 운영 데이터베이스의 URL을 넣으면 안 됩니다.

## 운영 배포와 2차 지급 연동

GitHub Actions와 서버의 배포 설정은 [운영 배포 문서](./docs/deployment.md)에 있습니다. 서버 작업은 [로컬 Codex 프롬프트](./docs/local-codex-deploy.md)로 진행합니다. 공개 출시 전 실제 SMTP, 운영자 다중 인증, 보관 정책, 오프사이트 백업과 복원을 검증해야 합니다.

2차에서는 은행 계약과 테스트 환경을 확보한 뒤 승인된 원화 보상을 이체 API에 연결합니다. 요청의 중복 처리 방지, 이체 결과 조회와 대사, 수취인 확인을 검증한 뒤 실송금을 활성화합니다.

[AGPL-3.0](./LICENSE)
