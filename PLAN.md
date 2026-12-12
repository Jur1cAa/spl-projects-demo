# SPL Projects · Raspored, VTR i instalacija

1. Sačuvati izvornu inačicu i zasebnu SQLite kopiju. Zadržati stare sate i financijske zapise. Ukloniti dvije suvišne cjeline iz financijskih postavki.
2. Razdvojiti stalnu ekipu od rasporeda po danu. Omogućiti premještaj radnika i ispomoć voditelja bez čekanja na prihvaćanje. Provjeriti da za osobu i datum postoji najviše jedno aktivno gradilište. Ranije odrađene minute sačuvati i uključiti u izvještaje samo jednom.
3. Omogućiti unos, dovršavanje i uređivanje VTR-a po gradilištu s opisom, datumima, satima i materijalom. Ograničiti pristup upravi i pripadajućim voditeljima.
4. Uskladiti zvonce, Web Push i instalaciju iz preglednika. Provjeriti manifest, prekid veze i primitak probne poruke u lokalnom pregledniku.
5. Pakirati kod bez baze i ključeva. Provjeriti izgradnju, TLS, prvu prijavu i ponovni start u izoliranom Dockeru, sigurnosnu kopiju i pokretanje iz ZIP-a.
6. Provjeriti sve četiri uloge s izmišljenim podacima i osvježiti privatni pregled uz očuvanje njegove baze.

Za stvarno puštanje u rad na Oracle Cloudu slijedite [ORACLE.md](ORACLE.md). Na konačnoj domeni potvrdite javni certifikat, instalaciju i dostavu na fizičke mobitele.
