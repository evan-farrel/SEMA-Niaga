.PHONY: start analyze audit-go build-java build-cpp check git-status

start:
	node server.js

analyze:
	java java/AnalisisStok.java --json

audit-go:
	go run go/audit_keuangan.go --json

build-java:
	javac java/AnalisisStok.java

build-cpp:
	g++ -std=c++17 -O2 cpp/pos_calculator.cpp -o cpp/pos_calculator

check:
	node --check server.js
	node --check api/api-git.js

git-status:
	git status --short
